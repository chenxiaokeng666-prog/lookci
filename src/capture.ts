// Capture orchestration (D15: Option A over persistent `maestro mcp` session):
// per segment, run it via Maestro MCP, settle via `simctl io screenshot`, then dump `inspect_screen`.
import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { arch } from "node:os";
import { join, resolve } from "node:path";
import { affectedScreens, type Config } from "./config.ts";
import { splitFlow, type Segment } from "./flow.ts";
import { determinismCommands, pickDevice, runtimeName, type SimList } from "./ios.ts";
import { openMaestroSession, type OpenMaestro } from "./maestro.ts";
import { fromMaestroHierarchy } from "./maestro-hierarchy.ts";
import type { CaptureRequest, CaptureSummary } from "./mcp.ts";
import { samePixels } from "./pixel.ts";
import { settle } from "./settle.ts";
import { maskRects, pngWidth, type Store } from "./store.ts";

const MAESTRO_DRIVER = "dev.mobile.maestro-driver-iosUITests.xctrunner";

export type Exec = (cmd: string, args: string[]) => Promise<string>;

export const realExec: Exec = (cmd, args) =>
  new Promise((ok, fail) =>
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? fail(new Error(`${cmd} ${args.join(" ")} failed: ${stderr || err.message}`)) : ok(stdout),
    ),
  );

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

export async function capture(
  deps: { config: Config; store: Store; exec?: Exec; openMaestro?: OpenMaestro; cwd?: string },
  req: CaptureRequest,
): Promise<CaptureSummary> {
  const { config, store, exec = realExec, openMaestro = openMaestroSession, cwd = process.cwd() } = deps;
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

  const sims = JSON.parse(await exec("xcrun", ["simctl", "list", "devices", "available", "-j"])) as SimList;
  const device = pickDevice(sims, config.device.ios);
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
    await exec("xcrun", ["simctl", "boot", udid]);
    await exec("xcrun", ["simctl", "bootstatus", udid, "-b"]);
  }
  const fingerprint = {
    platform: "ios" as const,
    device: device.name,
    runtime: device.runtime,
    xcode: (await exec("xcodebuild", ["-version"])).split("\n")[0]!.replace(/^Xcode /, "").trim(),
    macos: (await exec("sw_vers", ["-productVersion"])).trim(),
    arch: arch(),
  };
  await exec("xcrun", ["simctl", "install", udid, resolve(cwd, config.app.ios)]);

  const runId = await store.createRun({ fingerprint, partial: wanted !== undefined });
  const work = join(store.root, "runs", runId, "segments");
  await mkdir(work, { recursive: true });
  const shotFile = join(work, "shot.png");
  const maskIds = new Set(config.determinism.masks);
  const { appearance } = config.determinism;
  const screens: CaptureSummary["screens"] = [];

  const maestro = await openMaestro(udid, { cwd });
  try {
    const hierarchy = async () => fromMaestroHierarchy(await maestro.hierarchy());
    for (const look of appearance) {
      for (const argv of determinismCommands(udid, { appearance: look, locale: config.determinism.locale, reduceMotion: config.determinism.reduceMotion })) {
        await exec("xcrun", ["simctl", ...argv]);
      }
      for (const flow of flows) {
        const last = flow.segments.findLastIndex((s) => !wanted || wanted.has(s.screen));
        for (const seg of flow.segments.slice(0, last + 1)) {
          if (seg.commandCount > 0) {
            await writeFile(join(work, `${seg.screen}.yaml`), seg.yaml);
            await maestro.run(seg.yaml);
          }
          if (wanted && !wanted.has(seg.screen)) continue;
          // Only dump a pre-settle hierarchy when masks are configured; saves a round-trip otherwise.
          const before = maskIds.size > 0 ? await hierarchy() : undefined;
          const { png, stable } = await settle({
            shoot: async () => {
              await exec("xcrun", ["simctl", "io", udid, "screenshot", shotFile]);
              return readFile(shotFile);
            },
            same: (a, b) => samePixels(a, b, before ? maskRects(before, maskIds, pngWidth(a)) : []),
          });
          const key = appearance.length > 1 && look !== "light" ? `${seg.screen}@${look}` : seg.screen;
          await store.writeScreen(runId, key, { png, tree: await hierarchy(), stable });
          screens.push({ key, stable });
        }
      }
    }
  } finally {
    await maestro.close();
  }
  await store.finishRun(runId);
  return { runId, screens };
}
