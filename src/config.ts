// lookci.yml: parse + validate. Config is a trust boundary (it names files and shell args).
import { matchesGlob } from "node:path";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";

const Appearance = z.enum(["light", "dark"]);

const Schema = z.strictObject({
  version: z.literal(1),
  app: z.strictObject({ ios: z.string().min(1) }),
  /** A Maestro flow file or a directory of flows. */
  flows: z.string().min(1),
  device: z.strictObject({
    ios: z.strictObject({ name: z.string().min(1), runtime: z.string().min(1).optional() }),
  }),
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
});

export type Config = z.infer<typeof Schema>;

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
