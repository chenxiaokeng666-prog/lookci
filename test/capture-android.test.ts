import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, type Exec } from "../src/capture.ts";
import { parseConfig, resolvePlatform } from "../src/config.ts";
import { fingerprintId } from "../src/fingerprint.ts";
import type { OpenMaestro } from "../src/maestro.ts";
import { openStore } from "../src/store.ts";
import { png } from "./helpers.ts";

const hierarchy = await readFile(new URL("./fixtures/maestro-inspect-android-chat-modal.json", import.meta.url), "utf8");
const props = "[ro.build.version.sdk]: [36]\n[ro.build.fingerprint]: [google/sdk_gphone64_arm64/emu64a:16/BE2A]\n[ro.product.cpu.abi]: [arm64-v8a]\n";

/** Fake Mac with a fake emulator: records every adb / emulator / maestro call. */
function fakeDroid(opts: { running?: boolean; avd?: string } = {}) {
  const calls: string[] = [];
  const started: string[][] = [];
  let up = opts.running ?? true;
  const exec: Exec = async (cmd, args) => {
    const a = args.join(" ");
    if (cmd.endsWith("adb")) calls.push("adb " + a);
    else calls.push(`${cmd} ${a}`);
    if (!cmd.endsWith("adb")) return "";
    if (a === "devices") return up ? "List of devices attached\nemulator-5554\tdevice\n\n" : "List of devices attached\n\n";
    if (a.endsWith("emu kill")) up = false;
    if (a.endsWith("emu avd name")) return `${opts.avd ?? "Pixel_9"}\r\nOK\r\n`;
    if (a.endsWith("getprop sys.boot_completed")) return "1\n";
    if (a.endsWith("shell getprop")) return props;
    if (a.endsWith("shell wm density")) return "Physical density: 420\n";
    if (args.includes("pull")) await writeFile(args.at(-1)!, png(10, 10, [255, 255, 255]));
    return "";
  };
  const startEmulator = (argv: string[]) => {
    started.push(argv);
    up = true;
  };
  const openMaestro: OpenMaestro = async (id) => {
    calls.push(`maestro.open ${id}`);
    return {
      async run() {
        calls.push("maestro.run");
      },
      async hierarchy() {
        calls.push("maestro.hierarchy");
        return hierarchy;
      },
      async close() {
        calls.push("maestro.close");
      },
    };
  };
  return { exec, openMaestro, startEmulator, calls, started };
}

async function project(yml = "") {
  const dir = await mkdtemp(join(tmpdir(), "lookci-droid-"));
  await mkdir(join(dir, "flows"));
  await writeFile(join(dir, "flows", "main.yaml"), "appId: com.example.demo\n---\n- launchApp\n- takeScreenshot: chat\n- tapOn: Performance\n- takeScreenshot: performance\n");
  const config = parseConfig(`version: 1
app: { android: { apk: build/app.apk, package: com.example.demo } }
flows: flows
device: { android: { avd: Pixel_9, timezone: Europe/Paris } }
${yml}`);
  return { dir, config, store: openStore(join(dir, ".lookci")) };
}

const deps = (f: ReturnType<typeof fakeDroid>, p: Awaited<ReturnType<typeof project>>) =>
  ({ config: p.config, store: p.store, exec: f.exec, openMaestro: f.openMaestro, startEmulator: f.startEmulator, sleep: async () => {}, cwd: p.dir });

test("android capture: finds the emulator by AVD name, pins determinism, installs, shoots via screencap, stores a dp tree", async () => {
  const p = await project();
  const f = fakeDroid();
  const s = await capture(deps(f, p), {});
  assert.deepEqual(s.screens.map((x) => x.key), ["chat", "performance"]);
  assert.deepEqual(f.started, [], "already running: no boot");
  assert.ok(f.calls.includes("adb -s emulator-5554 emu avd name"));
  assert.ok(f.calls.includes(`adb -s emulator-5554 install -r ${join(p.dir, "build/app.apk")}`));
  assert.ok(f.calls.includes("adb -s emulator-5554 shell cmd alarm set-timezone Europe/Paris"));
  assert.ok(f.calls.includes("adb -s emulator-5554 shell cmd locale set-app-locales com.example.demo --locales en-US"));
  assert.ok(f.calls.some((c) => c.startsWith("adb -s emulator-5554 pull /data/local/tmp/lookci-shot.png")));
  assert.ok(f.calls.includes("maestro.open emulator-5554"));
  assert.ok(!f.calls.some((c) => c.startsWith("xcrun")), "no iOS tooling on an Android run");
  const run = await p.store.readRun(s.runId);
  assert.deepEqual(run.fingerprint, { platform: "android", device: "Pixel_9", api: "36", image: "google/sdk_gphone64_arm64/emu64a:16/BE2A", abi: "arm64-v8a", density: 420, fontScale: 1, tz: "Europe/Paris" });
  const tree = JSON.parse(await readFile(join(p.store.root, "runs", s.runId, "chat.a11y.json"), "utf8"));
  assert.equal(tree.platform, "android");
  assert.ok(Math.abs(tree.frame.width - 411.43) < 0.01, "px converted to dp with the measured density");
});

test("android capture boots the AVD headless when none is running, then waits for boot", async () => {
  const p = await project();
  const f = fakeDroid({ running: false });
  await capture(deps(f, p), { screens: ["chat"] });
  assert.deepEqual(f.started, [["-avd", "Pixel_9", "-no-window", "-no-audio", "-no-boot-anim", "-timezone", "Europe/Paris"]]);
  assert.ok(f.calls.includes("adb -s emulator-5554 shell getprop sys.boot_completed"));
});

test("a running emulator of another AVD is not ours: boot ours, never tap the wrong device", async () => {
  const p = await project();
  const f = fakeDroid({ avd: "Other_AVD" });
  // The fake lists one emulator forever, named Other_AVD: ours never appears.
  await assert.rejects(capture({ ...deps(f, p), bootTimeoutMs: 0 }, {}), /did not appear/);
  assert.equal(f.started.length, 1);
  assert.ok(!f.calls.some((c) => c.startsWith("maestro.open")));
});

test("two appearances on Android: name and name@dark, determinism pinned before each look", async () => {
  const p = await project("determinism: { appearance: [light, dark] }");
  const f = fakeDroid();
  const s = await capture(deps(f, p), { screens: ["chat"] });
  assert.deepEqual(s.screens.map((x) => x.key), ["chat", "chat@dark"]);
  const nights = f.calls.filter((c) => /uimode night (yes|no)$/.test(c)); // the pins, not the prior read or the restore
  assert.deepEqual(nights.map((c) => c.split(" ").at(-1)), ["no", "yes"]);
});

test("platform resolution: the only configured platform, else ios; asking for an unconfigured one fails", async () => {
  const droid = (await project()).config;
  assert.equal(resolvePlatform(droid), "android");
  assert.equal(resolvePlatform(droid, "android"), "android");
  assert.throws(() => resolvePlatform(droid, "ios"), /app\.ios/);
  const both = parseConfig(`version: 1
app: { ios: build/App.app, android: { apk: a.apk, package: com.example.demo } }
flows: flows
device: { ios: { name: iPhone 16 }, android: { avd: Pixel_9 } }
`);
  assert.equal(resolvePlatform(both), "ios");
  assert.equal(resolvePlatform(both, "android"), "android");
});

test("an android run can never be compared with an ios baseline: fingerprints (and so baseline folders) differ", async () => {
  const p = await project();
  const f = fakeDroid();
  const s = await capture(deps(f, p), { screens: ["chat"] });
  const run = await p.store.readRun(s.runId);
  assert.notEqual(run.fingerprintId, fingerprintId({ platform: "ios", device: "Pixel_9", runtime: "36", xcode: "16.2", macos: "15.2", arch: "arm64" }));
});
