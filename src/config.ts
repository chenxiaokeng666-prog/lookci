// lookci.yml: parse + validate. Config is a trust boundary (it names files and shell args).
import { matchesGlob } from "node:path";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";

const Appearance = z.enum(["light", "dark"]);

// Android values reach `adb shell` (a device-side shell) and the emulator argv: allow-list them, never escape them.
const AndroidPackage = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/, "use an application id like com.example.app");
const Avd = z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/, "use the AVD name from `emulator -list-avds`");
const Timezone = z.string().regex(/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/, "use an IANA zone like Europe/Paris");

const Names = (one: z.ZodType<string>) =>
  z.union([one, z.array(one).min(1)]).refine((n) => !Array.isArray(n) || new Set(n).size === n.length, "duplicate device");
/** A bare name or list is shorthand for the object form: `ios: iPhone 17e` = `ios: { name: iPhone 17e }`. */
const shorthand = (key: string) => (d: unknown) => (typeof d === "string" || Array.isArray(d) ? { [key]: d } : d);

/** D25: whole-run variants. Each is its own run (and fingerprint) on every device, besides the plain one. */
export const VARIANTS = ["largeText", "dark"] as const;
export type Variant = (typeof VARIANTS)[number];

const Schema = z.strictObject({
  version: z.literal(1),
  app: z.strictObject({
    ios: z.string().min(1).optional(),
    android: z.strictObject({ apk: z.string().min(1), package: AndroidPackage }).optional(),
  }),
  /** A Maestro flow file or a directory of flows. */
  flows: z.string().min(1),
  device: z.strictObject({
    /** D25: one or several simulators, captured one at a time. */
    ios: z.preprocess(shorthand("name"), z.strictObject({ name: Names(z.string().min(1)), runtime: z.string().min(1).optional() })).optional(),
    /** D21: `timezone` is the emulator's zone (iOS inherits the host's); `fontScale` is Settings > Font size (1 = default). D25: `avd` may be a list. */
    android: z.preprocess(shorthand("avd"), z.strictObject({ avd: Names(Avd), timezone: Timezone.default("UTC"), fontScale: z.number().min(0.85).max(2).default(1) })).optional(),
  }),
  /** D25: extra whole-run captures per device (`largeText`: biggest accessibility text; `dark`: dark appearance). */
  variants: z.array(z.enum(VARIANTS)).default([]).transform((v) => [...new Set(v)]),
  /** D25: seconds before a command (`exec`), a boot (`boot`) or a Maestro step (`flow`) is abandoned and the device lookci booted is shut down. */
  timeouts: z.strictObject({
    exec: z.number().int().min(1).max(3600).default(60),
    boot: z.number().int().min(1).max(3600).default(240),
    flow: z.number().int().min(1).max(3600).default(300),
  }).prefault({}),
  determinism: z
    .strictObject({
      locale: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "use a POSIX locale like en_US").default("en_US"),
      appearance: z.union([Appearance, z.array(Appearance).min(1)]).default(["light"])
        .transform((a) => (Array.isArray(a) ? [...new Set(a)] : [a])),
      reduceMotion: z.boolean().default(true),
      /** accessibilityIdentifiers whose frames are painted out before diffing. */
      masks: z.array(z.string().min(1)).default([]),
      /** Fraction of changed pixels still reported as unchanged. 0 = exact. */
      tolerance: z.number().min(0).max(0.1).default(0),
    })
    .prefault({}),
  /** D20: `yolo` fixes every finding and re-reviews; `review` walks screen by screen. Read by the swarm skill, not by lookci. */
  mode: z.enum(["yolo", "review"]).default("yolo"),
  /** Taste choices the project owns. A name matching a review check (e.g. `emoji-icon`) drops that check's findings; other names are for the swarm. */
  style: z.strictObject({ allow: z.array(z.string().min(1)).default([]) }).prefault({}),
  /** glob → screen names, for `capture --affected`. */
  affected: z.record(z.string(), z.array(z.string().min(1))).default({}),
}).superRefine((c, ctx) => {
  if (!c.app.ios && !c.app.android) ctx.addIssue({ code: "custom", path: ["app"], message: "configure at least one platform: app.ios or app.android" });
  for (const p of ["ios", "android"] as const) {
    if (c.app[p] && !c.device[p]) ctx.addIssue({ code: "custom", path: ["device", p], message: `device.${p} is required when app.${p} is set` });
  }
});

export type Config = z.infer<typeof Schema>;

export type Platform = "ios" | "android";

/** The platform to capture: the one asked for (it must be configured), else the only configured one, else ios. */
export function resolvePlatform(config: Config, want?: Platform): Platform {
  if (want) {
    if (!config.app[want]) throw new Error(`No app.${want} in lookci.yml; cannot capture ${want}.`);
    return want;
  }
  return !config.app.ios && config.app.android ? "android" : "ios";
}

/** The configured devices of a platform: simulator names or AVD names, in capture order. */
export function deviceNames(config: Config, platform: Platform): string[] {
  const names = platform === "ios" ? config.device.ios!.name : config.device.android!.avd;
  return Array.isArray(names) ? names : [names];
}

export class ConfigError extends Error {}

export function parseConfig(text: string): Config {
  const result = Schema.safeParse(parse(text));
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new ConfigError(`Invalid lookci.yml:\n${lines.join("\n")}`);
}

export async function loadConfig(file = "lookci.yml"): Promise<Config> {
  return parseConfig(await readFile(file, "utf8"));
}

export function affectedScreens(config: Config, changedFiles: string[]): string[] {
  const screens = new Set<string>();
  for (const [glob, names] of Object.entries(config.affected)) {
    if (changedFiles.some((f) => matchesGlob(f, glob))) names.forEach((n) => screens.add(n));
  }
  return [...screens];
}
