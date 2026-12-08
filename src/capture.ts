// Capture orchestration (D15: Option A over persistent `maestro mcp` session):
// per segment, run it via Maestro MCP, settle via `simctl io screenshot` (iOS) or `screencap` (Android, D21), then dump `inspect_screen`.
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { arch, homedir } from "node:os";
import { join, resolve } from "node:path";
import * as android from "./android.ts";
import { affectedScreens, deviceNames, resolvePlatform, type Config, type Variant } from "./config.ts";
import type { Fingerprint } from "./fingerprint.ts";
import { splitFlow, type Segment } from "./flow.ts";
import { DEFAULT_TEXT, LARGE_TEXT, determinismCommands, pickDevice, runtimeName, type SimList } from "./ios.ts";
import { openMaestroSession, type OpenMaestro } from "./maestro.ts";
import { fromMaestroHierarchy } from "./maestro-hierarchy.ts";
import type { CaptureRequest, CaptureSummary } from "./mcp.ts";
import { samePixels } from "./pixel.ts";
import { settle } from "./settle.ts";
import { maskRects, newRunId, pngWidth, runLabel, type Store } from "./store.ts";

const MAESTRO_DRIVER = "dev.mobile.maestro-driver-iosUITests.xctrunner";

/** `timeoutMs`: the process is killed and the call fails when it runs longer (D25). */
export type Exec = (cmd: string, args: string[], opts?: { timeoutMs?: number }) => Promise<string>;

const DEFAULT_EXEC_TIMEOUT_MS = 60_000;
const seconds = (ms: number) => `${ms / 1000} s`;

export const realExec: Exec = (cmd, args, { timeoutMs = DEFAULT_EXEC_TIMEOUT_MS } = {}) =>
  new Promise((ok, fail) =>
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, killSignal: "SIGKILL" }, (err, stdout, stderr) =>
      err
        ? fail(new Error(err.killed ? `${cmd} ${args.join(" ")} timed out after ${seconds(timeoutMs)}` : `${cmd} ${args.join(" ")} failed: ${stderr || err.message}`))
        : ok(stdout),
    ),
  );

/** Bounds a call that may never return (a hung simulator, a stuck Maestro). The call itself keeps running if it ignores the limit. */
function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`${what} timed out after ${seconds(ms)}`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Every command gets a deadline: the real exec kills the process, and the race also frees us from an exec that ignores it. */
const timed = (exec: Exec, defaultMs: number): Exec => (cmd, args, o) => {
  const ms = o?.timeoutMs ?? defaultMs;
  return withTimeout(exec(cmd, args, { timeoutMs: ms }), ms, `${cmd} ${args.join(" ")}`);
};

async function flowFiles(path: string): Promise<string[]> {
  if (!(await stat(path)).isDirectory()) return [path];
  return (await readdir(path)).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => join(path, f));
}

async function changedSince(exec: Exec, cwd: string, ref: string): Promise<string[]> {
  // ref comes from agents (MCP) and the CLI: never let it be read as a git option.
  if (!ref.trim() || ref.startsWith("-") || ref.includes("\0")) throw new Error(`Invalid git ref ${JSON.stringify(ref)}`);
  // --relative: paths relative to cwd, like ls-files below and the `affected` globs. -z: raw non-ASCII paths.
  const tracked = await exec("git", ["-C", cwd, "diff", "-z", "--name-only", "--relative", "--end-of-options", ref, "--"]);
  const untracked = await exec("git", ["-C", cwd, "ls-files", "-z", "--others", "--exclude-standard"]);
  return `${tracked}\0${untracked}`.split("\0").filter(Boolean);
}

export type CaptureDeps = {
  config: Config;
  store: Store;
  exec?: Exec;
  openMaestro?: OpenMaestro;
  cwd?: string;
  /** Android only: start the emulator in the background (default: a detached spawn). Returns a way to kill that process. */
  startEmulator?: (argv: string[]) => (() => void | Promise<void>) | void;
  sleep?: (ms: number) => Promise<void>;
  /** D25: override `lookci.yml` `timeouts`, in ms. A command, a boot (boot, bootstatus, install, emulator start), a Maestro step. */
  execTimeoutMs?: number;
  bootTimeoutMs?: number;
  flowTimeoutMs?: number;
};

type Limits = { execMs: number; bootMs: number; flowMs: number };

/** What lookci booted and must shut down afterwards. Unset when the device was already running: that one is the owner's. */
type Booted = { stop?: () => Promise<void> };

/** A booted device with the app installed, ready for Maestro. `density` is Android's dpi (px → dp). */
type Target = {
  id: string;
  density?: number;
  fingerprint(variant?: Variant): Fingerprint;
  pin(look: "light" | "dark", variant?: Variant): Promise<void>;
  screenshot(file: string): Promise<void>;
  /** After the device's last run, success or not: put back what `pin` changed and let go of what blocks the next device. Throws what it could not undo. */
  release(): Promise<void>;
};

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const MAESTRO_PORT = "22087";

/** Runs every step, even after one fails; throws all the failures together. */
async function allSteps(steps: (() => Promise<unknown>)[]): Promise<void> {
  const errors: string[] = [];
  for (const step of steps) await step().catch((e: unknown) => void errors.push(message(e)));
  if (errors.length) throw new Error(errors.join("; "));
}

async function prepareIos(exec: Exec, config: Config, cwd: string, limits: Limits, name: string, booted: Booted, sleep: (ms: number) => Promise<void>): Promise<Target> {
  const sims = JSON.parse(await exec("xcrun", ["simctl", "list", "devices", "available", "-j"])) as SimList;
  const device = pickDevice(sims, { ...config.device.ios!, name });
  const { udid } = device;
  // Maestro's iOS driver listens on fixed port 22087: one left on another booted simulator answers
  // taps and hierarchy reads for that device while screenshots come from ours.
  const others = Object.entries(sims.devices)
    .filter(([runtime]) => runtimeName(runtime))
    .flatMap(([, ds]) => ds)
    .filter((d) => d.state === "Booted" && d.udid !== udid);
  for (const other of others) {
    // shortcut: a simulator we can't inspect is skipped, not fatal; it may still hold the port.
    const jobs = await exec("xcrun", ["simctl", "spawn", other.udid, "launchctl", "list"]).catch(() => "");
    // launchctl list: "PID\tStatus\tLabel"; PID is "-" for a job that isn't running.
    if (jobs.split("\n").some((l) => /^\d+\t/.test(l) && l.includes(MAESTRO_DRIVER)))
      throw new Error(
        `Maestro's driver is running on another booted simulator "${other.name}" (${other.udid}) and holds port 22087, so taps would reach that device instead of "${device.name}". ` +
          `Stop it with \`xcrun simctl terminate ${other.udid} ${MAESTRO_DRIVER}\` (or shut that simulator down), then capture again.`,
      );
  }
  if (!device.booted) {
    booted.stop = () => exec("xcrun", ["simctl", "shutdown", udid]).then(() => {}); // set first: a boot that hangs is still shut down
    await exec("xcrun", ["simctl", "boot", udid], { timeoutMs: limits.bootMs });
    await exec("xcrun", ["simctl", "bootstatus", udid, "-b"], { timeoutMs: limits.bootMs });
  }
  const base: Fingerprint = {
    platform: "ios",
    device: device.name,
    runtime: device.runtime,
    xcode: (await exec("xcodebuild", ["-version"])).split("\n")[0]!.replace(/^Xcode /, "").trim(),
    macos: (await exec("sw_vers", ["-productVersion"])).trim(),
    arch: arch(),
  };
  await exec("xcrun", ["simctl", "install", udid, resolve(cwd, config.app.ios!)], { timeoutMs: limits.bootMs });
  // What `pin` will change, read first so `release` can put it back. A value we can't read falls back to the simulator's default.
  const ui = (key: string) => exec("xcrun", ["simctl", "ui", udid, key]).then((out) => out.trim(), () => "");
  const varies = config.variants.includes("largeText");
  const priorLook = /^(light|dark)$/.exec(await ui("appearance"))?.[0] ?? "light";
  const priorText = varies ? (/^[a-z-]+$/.exec(await ui("content_size"))?.[0] ?? DEFAULT_TEXT) : undefined;
  return {
    id: udid,
    fingerprint: (variant) => ({ ...base, ...(variant && { variant }) }),
    async pin(look, variant) {
      const { locale, reduceMotion } = config.determinism;
      // The text size is pinned only when a variant changes it, and then in every run, so largeText never leaks into the next one.
      const textSize = varies ? (variant === "largeText" ? LARGE_TEXT : DEFAULT_TEXT) : undefined;
      for (const argv of determinismCommands(udid, { appearance: look, locale, reduceMotion, ...(textSize && { textSize }) })) await exec("xcrun", ["simctl", ...argv]);
    },
    async screenshot(file) {
      await exec("xcrun", ["simctl", "io", udid, "screenshot", file]);
    },
    release: () =>
      allSteps([
        () => exec("xcrun", ["simctl", "ui", udid, "appearance", priorLook]),
        ...(priorText ? [() => exec("xcrun", ["simctl", "ui", udid, "content_size", priorText])] : []),
        // Maestro's driver outlives its session and keeps port 22087 on a simulator we don't shut down; the next device's check would fail on it.
        async () => {
          await exec("xcrun", ["simctl", "terminate", udid, MAESTRO_DRIVER]).catch(() => {}); // not running is fine
          // shortcut: a missing or failing `lsof` counts as "free"; upgrade if a platform without it must hand over devices.
          for (const end = Date.now() + limits.execMs; (await exec("lsof", ["-nP", `-iTCP:${MAESTRO_PORT}`, "-sTCP:LISTEN", "-t"]).catch(() => "")).trim(); await sleep(500)) {
            if (Date.now() >= end) throw new Error(`Maestro's driver still holds port ${MAESTRO_PORT} ${seconds(limits.execMs)} after it was stopped on ${udid}`);
          }
        },
      ]),
  };
}

/** A tool from the Android SDK: ANDROID_HOME, ANDROID_SDK_ROOT, or Android Studio's macOS default; else whatever is on PATH. */
function sdkTool(...path: string[]): string {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(homedir(), "Library", "Android", "sdk");
  const file = join(sdk, ...path);
  return existsSync(file) ? file : path.at(-1)!;
}

/**
 * SIGKILLs a whole process group and waits until it is gone. `emulator` is only a launcher: the `qemu-system-*` it starts is a child in the same group,
 * and killing the launcher alone leaves it running headless. Exported for the test.
 */
export async function killProcessGroup(pid: number, waitMs = 5000): Promise<void> {
  const gone = (signal: "SIGKILL" | 0) => {
    try {
      process.kill(-pid, signal);
      return false;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ESRCH") return true;
      throw e;
    }
  };
  if (gone("SIGKILL")) return;
  for (const end = Date.now() + waitMs; !gone(0); await realSleep(50)) {
    if (Date.now() >= end) throw new Error(`Emulator process group ${pid} is still running after SIGKILL`);
  }
}

const realStartEmulator = (argv: string[]) => {
  // Detached (its own process group) and silent so it survives a crash of lookci; capture shuts down what it started. Never a window (the owner is working).
  const child = spawn(sdkTool("emulator", "emulator"), argv, { detached: true, stdio: "ignore" });
  child.on("error", () => {}); // a missing binary surfaces as "did not appear" below
  child.unref();
  return () => (child.pid === undefined ? Promise.resolve() : killProcessGroup(child.pid));
};

async function prepareAndroid(deps: CaptureDeps, exec: Exec, config: Config, cwd: string, limits: Limits, avd: string, booted: Booted): Promise<Target> {
  const { startEmulator = realStartEmulator, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = deps;
  const { bootMs } = limits;
  const adb = sdkTool("platform-tools", "adb");
  const dev = config.device.android!;
  const app = config.app.android!;
  const shell = (serial: string, ...args: string[]) => exec(adb, ["-s", serial, "shell", ...args]);
  const fontScale = (variant?: Variant) => (variant === "largeText" ? android.LARGE_FONT_SCALE : dev.fontScale);

  // Identify by AVD name, never by "the only emulator": another AVD's serial would take the taps.
  const find = async (): Promise<string | undefined> => {
    for (const serial of android.emulatorSerials(await exec(adb, ["devices"]))) {
      if (android.parseAvdName(await exec(adb, ["-s", serial, "emu", "avd", "name"]).catch(() => "")) === avd) return serial;
    }
    return undefined;
  };
  let found = await find();
  if (!found) {
    const killProcess = startEmulator(android.bootArgs(avd, dev.timezone));
    let serial: string | undefined;
    // Set before waiting: an emulator that never finishes booting is still shut down. `emu kill` needs the serial; before it is known, kill the process.
    booted.stop = async () => {
      if (!serial) return void (await killProcess?.());
      await exec(adb, ["-s", serial, "emu", "kill"]);
      for (const deadline = Date.now() + limits.execMs; android.emulatorSerials(await exec(adb, ["devices"])).includes(serial); await sleep(1000)) {
        if (Date.now() >= deadline) throw new Error(`Emulator "${avd}" (${serial}) is still up after \`emu kill\`.`);
      }
    };
    for (const deadline = Date.now() + bootMs; !(found = await find()); await sleep(2000)) {
      if (Date.now() >= deadline) {
        throw new Error(
          `Emulator "${avd}" did not appear within ${seconds(bootMs)}. Check \`emulator -list-avds\`, and that adb and the emulator are in the Android SDK (set ANDROID_HOME).`,
        );
      }
    }
    serial = found;
  }
  const id = found;
  for (const deadline = Date.now() + bootMs; (await shell(id, "getprop", "sys.boot_completed")).trim() !== "1"; await sleep(2000)) {
    if (Date.now() >= deadline) throw new Error(`Emulator "${avd}" (${id}) did not finish booting within ${seconds(bootMs)}.`);
  }
  const props = android.parseGetprop(await shell(id, "getprop"));
  const density = android.parseDensity(await shell(id, "wm", "density"));
  await exec(adb, android.installCommand(id, resolve(cwd, app.apk)), { timeoutMs: bootMs });
  // What `pin` changes device-wide, read first so `release` can put it back (the settings outlive the run in the AVD's userdata). An unreadable value falls back to "not set".
  const [fontScale0, night, locales, demoAllowed] = await Promise.all(android.priorCommands(id, app.package).map((argv) => exec(adb, argv).catch(() => "")));
  const font = android.parseSetting(fontScale0!);
  const demo = android.parseSetting(demoAllowed!);
  const prior: android.AndroidPrior = {
    night: android.parseNight(night!), locales: android.parseAppLocales(locales!),
    ...(font !== undefined && { fontScale: font }), ...(demo !== undefined && { demoAllowed: demo }),
  };
  return {
    id,
    density,
    fingerprint: (variant) => ({
      platform: "android",
      device: avd,
      api: props["ro.build.version.sdk"] ?? "unknown",
      image: props["ro.build.fingerprint"] ?? "unknown",
      abi: props["ro.product.cpu.abi"] ?? "unknown",
      density,
      fontScale: fontScale(variant),
      tz: dev.timezone,
      ...(variant && { variant }),
    }),
    async pin(look, variant) {
      const { locale, reduceMotion } = config.determinism;
      const settings = { appearance: look, locale, timezone: dev.timezone, fontScale: fontScale(variant), reduceMotion, package: app.package };
      for (const argv of android.determinismCommands(id, settings)) await exec(adb, argv);
    },
    async screenshot(file) {
      for (const argv of android.screenshotCommands(id, file)) await exec(adb, argv);
    },
    release: () => allSteps(android.restoreCommands(id, app.package, prior).map((argv) => () => exec(adb, argv))),
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One capture at a time per process, so a second request can never boot a device while the first one's is up. */
// shortcut: in-process only; two `lookci capture` processes can still overlap. Upgrade with a lock file in `.lookci/` if that bites.
let queue: Promise<unknown> = Promise.resolve();

export function capture(deps: CaptureDeps, req: CaptureRequest): Promise<CaptureSummary> {
  const turn = queue.then(() => captureAll(deps, req));
  queue = turn.catch(() => {});
  return turn;
}

/**
 * D25: devices strictly one at a time, each booted, pinned, installed, run through its variants, then shut down (only if lookci booted it)
 * before the next. One run per device and variant; the runs of one capture share a `batch`.
 */
async function captureAll(deps: CaptureDeps, req: CaptureRequest): Promise<CaptureSummary> {
  const { config, store, openMaestro = openMaestroSession, cwd = process.cwd() } = deps;
  const limits: Limits = {
    execMs: deps.execTimeoutMs ?? config.timeouts.exec * 1000,
    bootMs: deps.bootTimeoutMs ?? config.timeouts.boot * 1000,
    flowMs: deps.flowTimeoutMs ?? config.timeouts.flow * 1000,
  };
  const exec = timed(deps.exec ?? realExec, limits.execMs);
  const flows: { file: string; segments: Segment[] }[] = [];
  for (const file of await flowFiles(resolve(cwd, config.flows))) {
    flows.push({ file, segments: splitFlow(await readFile(file, "utf8")).segments });
  }
  const all = flows.flatMap((f) => f.segments.map((s) => s.screen));
  const dup = all.find((s, i) => all.indexOf(s) !== i);
  if (dup) throw new Error(`duplicate screen name "${dup}" across flow files`);
  // A run with no screens would mark every baseline missing (and `accept` would delete them).
  if (!all.length) throw new Error(`No \`takeScreenshot: <name>\` steps in ${config.flows}`);
  if (req.screens?.length === 0) throw new Error("No screens given; omit `screens` to capture all");

  let wanted: Set<string> | undefined;
  if (req.affectedSince !== undefined) {
    const changed = await changedSince(exec, cwd, req.affectedSince);
    const mapped = affectedScreens(config, changed);
    if (!mapped.length) throw new Error(`No screens are mapped to the ${changed.length} file(s) changed since ${req.affectedSince} (lookci.yml \`affected\`).`);
    wanted = new Set(mapped);
  }
  if (req.screens) wanted = new Set([...(wanted ?? []), ...req.screens]);
  const unknown = [...(wanted ?? [])].filter((s) => !all.includes(s));
  if (unknown.length) throw new Error(`Unknown screen(s): ${unknown.join(", ")}. Flows define: ${[...all].sort().join(", ")}`);

  const platform = resolvePlatform(config, req.platform);
  const configured = deviceNames(config, platform);
  const devices = req.device === undefined ? configured : configured.filter((d) => d === req.device);
  if (!devices.length) throw new Error(`Unknown device "${req.device}". lookci.yml has: ${configured.join(", ")}`);
  const choices = [undefined, ...config.variants];
  const variants = req.variant === undefined ? choices : choices.filter((v) => (v ?? "default") === req.variant);
  if (!variants.length) throw new Error(`Unknown variant "${req.variant}". lookci.yml has: ${["default", ...config.variants].join(", ")}`);
  const planned = devices.length * variants.length;
  const batch = planned > 1 ? { id: newRunId(), size: planned } : undefined;

  const maskIds = new Set(config.determinism.masks);
  const { appearance } = config.determinism;

  const runVariant = async (target: Target, variant?: Variant): Promise<CaptureSummary> => {
    const fingerprint = target.fingerprint(variant);
    const runId = await store.createRun({ fingerprint, partial: wanted !== undefined, ...(batch && { batch }) });
    const work = join(store.root, "runs", runId, "segments");
    await mkdir(work, { recursive: true });
    const shotFile = join(work, "shot.png");
    const screens: CaptureSummary["screens"] = [];
    const looks = variant === "dark" ? (["dark"] as const) : appearance;

    const opening = openMaestro(target.id, { cwd });
    const maestro = await withTimeout(opening, limits.flowMs, "Starting Maestro").catch((e: unknown) => {
      void opening.then((m) => m.close(), () => {}); // a late session must not outlive the capture
      throw e;
    });
    try {
      const hierarchy = async () =>
        fromMaestroHierarchy(await withTimeout(maestro.hierarchy(), limits.flowMs, "Maestro inspect_screen"), { density: target.density });
      for (const look of looks) {
        await target.pin(look, variant);
        for (const flow of flows) {
          const last = flow.segments.findLastIndex((s) => !wanted || wanted.has(s.screen));
          for (const seg of flow.segments.slice(0, last + 1)) {
            if (seg.commandCount > 0) {
              await writeFile(join(work, `${seg.screen}.yaml`), seg.yaml);
              await withTimeout(maestro.run(seg.yaml), limits.flowMs, `Maestro flow up to "${seg.screen}"`);
            }
            if (wanted && !wanted.has(seg.screen)) continue;
            // Only dump a pre-settle hierarchy when masks are configured; saves a round-trip otherwise.
            const before = maskIds.size > 0 ? await hierarchy() : undefined;
            const { png, stable } = await settle({
              shoot: async () => {
                await target.screenshot(shotFile);
                return readFile(shotFile);
              },
              same: (a, b) => samePixels(a, b, before ? maskRects(before, maskIds, pngWidth(a)) : []),
            });
            const key = looks.length > 1 && look !== "light" ? `${seg.screen}@${look}` : seg.screen;
            await store.writeScreen(runId, key, { png, tree: await hierarchy(), stable });
            screens.push({ key, stable });
          }
        }
      }
    } finally {
      await withTimeout(maestro.close(), limits.execMs, "Closing Maestro").catch(() => {});
    }
    await store.finishRun(runId);
    return { runId, screens, label: runLabel({ fingerprint }) };
  };

  const runs: CaptureSummary[] = [];
  const failures: string[] = [];
  const sleep = deps.sleep ?? realSleep;
  const labelOf = (name: string, variant?: Variant) => (variant ? `${name} · ${variant}` : name);
  let stuck: string | undefined; // a device lookci booted and could not shut down
  for (const name of devices) {
    if (stuck) {
      for (const variant of variants) failures.push(`${labelOf(name, variant)}: not booted, ${stuck}`);
      continue;
    }
    const booted: Booted = {};
    let target: Target | undefined;
    let next = 0; // the combination in progress; after a throw it and every later one of this device is uncaptured
    try {
      target = platform === "ios"
        ? await prepareIos(exec, config, cwd, limits, name, booted, sleep)
        : await prepareAndroid(deps, exec, config, cwd, limits, name, booted);
      for (; next < variants.length; next++) runs.push(await runVariant(target, variants[next]));
    } catch (e) {
      const first = labelOf(name, variants[next]);
      failures.push(`${first}: ${message(e)}`);
      for (const variant of variants.slice(next + 1)) failures.push(`${labelOf(name, variant)}: skipped, ${first} failed`);
    }
    // Always, before the device is shut down or handed to the next one: its settings persist, and Maestro's driver holds a fixed port.
    if (target) {
      try {
        await target.release();
      } catch (e) {
        failures.push(`${name}: could not restore settings: ${message(e)}`);
      }
    }
    if (booted.stop) {
      try {
        await booted.stop();
      } catch (e) {
        stuck = `${name} is still up (${message(e)}); shut it down yourself`;
        failures.push(`${name}: could not shut down: ${message(e)}`);
      }
    }
  }
  if (failures.length) {
    const missing = planned - runs.length; // every uncaptured combination, not every failing device
    throw new Error(
      `${missing ? `Capture failed for ${missing} of ${planned} combination(s)` : `Captured all ${planned} combination(s), but cleanup failed`}:\n${failures.map((f) => `  ${f}`).join("\n")}` +
        (runs.length ? `\nCaptured and kept: ${runs.map((r) => `${r.runId} (${r.label})`).join(", ")}` : ""),
    );
  }
  return batch ? { ...runs[0]!, batch: batch.id, runs } : runs[0]!;
}
