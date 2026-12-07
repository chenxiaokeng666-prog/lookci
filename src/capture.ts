// Capture orchestration (docs/04 option A): per segment, run it with Maestro, settle, then
// keep the screenshot + accessibility tree. Needs a Mac with Xcode + Maestro; tested with a fake exec.
// shortcut: CLI names/flags (`maestro --device`, `maestro hierarchy`) are unverified until spike S1.
import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { arch } from "node:os";
import { join, resolve } from "node:path";
import { affectedScreens, type Config } from "./config.ts";
import { determinismCommands, pickDevice, type SimList } from "./ios.ts";
import { fromMaestroHierarchy } from "./maestro-hierarchy.ts";
import type { CaptureRequest, CaptureSummary } from "./mcp.ts";
import { samePixels } from "./pixel.ts";
import { settle } from "./settle.ts";
import { maskRects, pngWidth, type Store } from "./store.ts";
import { splitFlow, type Segment } from "./flow.ts";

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
  deps: { config: Config; store: Store; exec?: Exec; cwd?: string },
  req: CaptureRequest,
): Promise<CaptureSummary> {
  const { config, store, exec = realExec, cwd = process.cwd() } = deps;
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

  const device = pickDevice(JSON.parse(await exec("xcrun", ["simctl", "list", "devices", "available", "-j"])) as SimList, config.device.ios);
  const { udid } = device;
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
  const hierarchy = async () => fromMaestroHierarchy(await exec("maestro", ["--device", udid, "hierarchy"]));
  const { appearance } = config.determinism;
  const screens: CaptureSummary["screens"] = [];

  for (const look of appearance) {
    for (const argv of determinismCommands(udid, { appearance: look, locale: config.determinism.locale, reduceMotion: config.determinism.reduceMotion })) {
      await exec("xcrun", ["simctl", ...argv]);
    }
    for (const flow of flows) {
      const last = flow.segments.findLastIndex((s) => !wanted || wanted.has(s.screen));
      for (const seg of flow.segments.slice(0, last + 1)) {
        if (seg.commandCount > 0) {
          // shortcut: segment files live in the run dir, so flow-relative paths (runFlow: file, addMedia) break; fix with S1.
          const segFile = join(work, `${seg.screen}.yaml`);
          await writeFile(segFile, seg.yaml);
          await exec("maestro", ["--device", udid, "test", segFile]);
        }
        if (wanted && !wanted.has(seg.screen)) continue;
        // shortcut: masks come from a tree dumped before settling; a mask that moves while settling is missed.
        const before = await hierarchy();
        const { png, stable } = await settle({
          shoot: async () => {
            await exec("xcrun", ["simctl", "io", udid, "screenshot", shotFile]);
            return readFile(shotFile);
          },
          same: (a, b) => samePixels(a, b, maskRects(before, maskIds, pngWidth(a))),
        });
        const key = appearance.length > 1 && look !== "light" ? `${seg.screen}@${look}` : seg.screen;
        await store.writeScreen(runId, key, { png, tree: await hierarchy(), stable });
        screens.push({ key, stable });
      }
    }
  }
  await store.finishRun(runId);
  return { runId, screens };
}
