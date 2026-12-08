// D25: device × variant matrix and resource safety in capture, all against fake Mac/emulator/Maestro (nothing boots).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { capture, killProcessGroup, realExec, type Exec } from "../src/capture.ts";
import { parseConfig } from "../src/config.ts";
import { fingerprintId } from "../src/fingerprint.ts";
import type { OpenMaestro } from "../src/maestro.ts";
import { openStore } from "../src/store.ts";
import { png } from "./helpers.ts";

const iosTree = JSON.stringify({ ui_schema: { platform: "ios" }, elements: [{ b: "[0,0][10,10]", a11y: "App", c: [] }] });
const androidTree = await readFile(new URL("./fixtures/maestro-inspect-android-chat-modal.json", import.meta.url), "utf8");
const props = "[ro.build.version.sdk]: [36]\n[ro.build.fingerprint]: [google/sdk_gphone64_arm64/emu64a:16/BE2A]\n[ro.product.cpu.abi]: [arm64-v8a]\n";
const hang = () => new Promise<never>(() => {});

type Sim = { udid: string; name: string; booted: boolean };
type MacOpts = { hangOn?: string; failShutdown?: string; failRunOn?: string; hangRunOn?: string };

/** A fake Mac whose simulators really boot and shut down, so "two up at once" is observable. */
function fakeMac(sims: Sim[], opts: MacOpts = {}) {
  const calls: string[] = [];
  const timeouts = new Map<string, number | undefined>();
  let maxUp = 0;
  const exec: Exec = async (cmd, args, o) => {
    const line = [cmd, ...args].join(" ");
    calls.push(line);
    timeouts.set(line, o?.timeoutMs);
    if (opts.hangOn && line.includes(opts.hangOn)) return hang();
    await Promise.resolve(); // a real call yields: lets two overlapping captures interleave
    const sim = (id: string) => sims.find((s) => s.udid === id)!;
    if (line.startsWith("xcrun simctl list"))
      return JSON.stringify({ devices: { "com.apple.CoreSimulator.SimRuntime.iOS-18-2": sims.map((s) => ({ udid: s.udid, name: s.name, state: s.booted ? "Booted" : "Shutdown", isAvailable: true })) } });
    if (args[0] === "simctl" && args[1] === "boot") {
      sim(args[2]!).booted = true;
      maxUp = Math.max(maxUp, sims.filter((s) => s.booted).length);
    }
    if (args[0] === "simctl" && args[1] === "shutdown") {
      if (args[2] === opts.failShutdown) throw new Error("simctl shutdown failed: busy");
      sim(args[2]!).booted = false;
    }
    if (args[0] === "simctl" && args[1] === "io") await writeFile(args.at(-1)!, png(10, 10, [255, 255, 255]));
    if (cmd === "xcodebuild") return "Xcode 16.2\n";
    if (cmd === "sw_vers") return "15.2\n";
    return "";
  };
  const opened: string[] = [];
  let closed = 0;
  const openMaestro: OpenMaestro = async (udid) => {
    opened.push(udid);
    return {
      async run() {
        if (udid === opts.hangRunOn) return hang();
        if (udid === opts.failRunOn) throw new Error("flow failed");
      },
      hierarchy: async () => iosTree,
      async close() {
        closed++;
      },
    };
  };
  return { exec, openMaestro, calls, timeouts, opened, sims, get maxUp() { return maxUp; }, get closed() { return closed; } };
}

const threeSims = () => [
  { udid: "A", name: "iPhone 17e", booted: false },
  { udid: "B", name: "iPhone 17 Pro", booted: false },
  { udid: "C", name: "iPhone 17 Pro Max", booted: false },
];

async function project(device: string, extra = "", app = "app: { ios: build/App.app }") {
  const dir = await mkdtemp(join(tmpdir(), "lookci-matrix-"));
  await mkdir(join(dir, "flows"));
  await writeFile(join(dir, "flows", "main.yaml"), "appId: x\n---\n- launchApp\n- takeScreenshot: home\n");
  const config = parseConfig(`version: 1\n${app}\nflows: flows\ndevice: { ${app.includes("android") ? "android" : "ios"}: ${device} }\n${extra}`);
  return { dir, config, store: openStore(join(dir, ".lookci")) };
}
const iosDeps = (p: Awaited<ReturnType<typeof project>>, m: ReturnType<typeof fakeMac>, more = {}) =>
  ({ config: p.config, store: p.store, exec: m.exec, openMaestro: m.openMaestro, cwd: p.dir, ...more });
const sims = (m: ReturnType<typeof fakeMac>, verb: string) => m.calls.filter((c) => c.startsWith(`xcrun simctl ${verb} `)).map((c) => c.split(" ")[3]);

test("iOS matrix: one device at a time, each booted then shut down before the next, one run per device in one batch", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro", "iPhone 17 Pro Max"]');
  const m = fakeMac(threeSims());
  const s = await capture(iosDeps(p, m), {});
  assert.deepEqual(m.calls.filter((c) => /simctl (boot|shutdown) /.test(c)).map((c) => c.split(" ").slice(2, 4).join(" ")),
    ["boot A", "shutdown A", "boot B", "shutdown B", "boot C", "shutdown C"]);
  assert.equal(m.maxUp, 1);
  assert.ok(m.sims.every((x) => !x.booted), "nothing lookci started is left up");
  assert.equal(s.runs?.length, 3);
  assert.deepEqual(s.runs!.map((r) => r.label), ["iPhone 17e", "iPhone 17 Pro", "iPhone 17 Pro Max"]);
  const metas = await Promise.all(s.runs!.map((r) => p.store.readRun(r.runId)));
  assert.equal(new Set(metas.map((r) => r.fingerprintId)).size, 3, "a device is part of the fingerprint, so baselines never mix");
  assert.ok(metas.every((r) => r.batch === s.batch && r.batchSize === 3));
  assert.deepEqual((await p.store.latestBatch()).map((r) => r.runId), s.runs!.map((r) => r.runId));
});

test("a plain config is unchanged: one run, no batch, no variant in the fingerprint, no text-size command", async () => {
  const p = await project("{ name: iPhone 17e }");
  const m = fakeMac(threeSims());
  const s = await capture(iosDeps(p, m), {});
  assert.equal(s.runs, undefined);
  const run = await p.store.readRun(s.runId);
  assert.equal(run.batch, undefined);
  assert.ok(!("variant" in run.fingerprint));
  assert.equal(run.fingerprintId, fingerprintId({ platform: "ios", device: "iPhone 17e", runtime: "iOS 18.2", xcode: "16.2", macos: "15.2", arch: run.fingerprint.platform === "ios" ? run.fingerprint.arch : "" }));
  assert.ok(!m.calls.some((c) => c.includes("content_size")));
});

test("variants: largeText sets the biggest text size, dark is a dark-only run, and each variant has its own fingerprint", async () => {
  const p = await project("iPhone 17e", "variants: [largeText, dark]\ndeterminism: { appearance: [light, dark] }");
  const m = fakeMac(threeSims());
  const s = await capture(iosDeps(p, m), {});
  assert.deepEqual(s.runs!.map((r) => r.label), ["iPhone 17e", "iPhone 17e · largeText", "iPhone 17e · dark"]);
  assert.deepEqual(s.runs!.map((r) => r.screens.map((x) => x.key)), [["home", "home@dark"], ["home", "home@dark"], ["home"]]);
  const sizes = m.calls.filter((c) => /content_size \S+$/.test(c)).map((c) => c.split(" ").at(-1));
  // pinned for every run once a variant changes it (the default run resets it too): 2 looks, 2 looks, 1 look; then restored to the prior value (unreadable here: the default)
  assert.deepEqual(sizes, ["large", "large", "accessibility-extra-extra-extra-large", "accessibility-extra-extra-extra-large", "large", "large"]);
  const metas = await Promise.all(s.runs!.map((r) => p.store.readRun(r.runId)));
  assert.deepEqual(metas.map((r) => r.fingerprint.variant), [undefined, "largeText", "dark"]);
  assert.equal(new Set(metas.map((r) => r.fingerprintId)).size, 3);
  assert.equal(sims(m, "boot").length, 1, "variants share one boot of the device");
  assert.equal(sims(m, "install").length, 1);
});

test("a device that was already running is the owner's: used, never shut down", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]');
  const all = threeSims();
  all[0]!.booted = true;
  const m = fakeMac(all);
  await capture(iosDeps(p, m), {});
  assert.deepEqual(sims(m, "boot"), ["B"]);
  assert.deepEqual(sims(m, "shutdown"), ["B"]);
  assert.equal(all[0]!.booted, true);
});

test("device and variant narrow the matrix; unknown ones are errors before anything boots", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]', "variants: [largeText]");
  const m = fakeMac(threeSims());
  const s = await capture(iosDeps(p, m), { device: "iPhone 17 Pro", variant: "largeText" });
  assert.equal(s.runs, undefined, "one combination is a plain single run");
  assert.equal((await p.store.readRun(s.runId)).fingerprint.variant, "largeText");
  assert.deepEqual(sims(m, "boot"), ["B"]);
  const m2 = fakeMac(threeSims());
  await assert.rejects(capture(iosDeps(p, m2), { device: "Pixel" }), /Unknown device "Pixel".*iPhone 17e, iPhone 17 Pro/);
  await assert.rejects(capture(iosDeps(p, m2), { variant: "dark" }), /Unknown variant "dark".*default, largeText/);
  assert.deepEqual(m2.calls, []);
});

test("every command gets a timeout: boot-class calls the boot limit, the rest the exec limit", async () => {
  const p = await project("iPhone 17e");
  const m = fakeMac(threeSims());
  await capture(iosDeps(p, m, { execTimeoutMs: 5000, bootTimeoutMs: 9000 }), {});
  assert.ok(m.timeouts.size > 8);
  for (const [call, ms] of m.timeouts) {
    assert.equal(ms, /simctl (boot|bootstatus|install) /.test(call) ? 9000 : 5000, call);
  }
});

test("timeouts come from lookci.yml unless the caller overrides them", async () => {
  const p = await project("iPhone 17e", "timeouts: { exec: 7, boot: 11 }");
  const m = fakeMac(threeSims());
  await capture(iosDeps(p, m), {});
  assert.equal(m.timeouts.get("xcrun simctl boot A"), 11_000);
  assert.equal(m.timeouts.get("xcrun simctl shutdown A"), 7_000);
});

test("the real exec kills a command that outlives its timeout", async () => {
  const started = Date.now();
  await assert.rejects(realExec("sleep", ["30"], { timeoutMs: 100 }), /sleep 30 timed out after 0\.1 s/);
  assert.ok(Date.now() - started < 5000);
});

test("a boot that hangs fails that combination with a clear message and shuts the device down", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]');
  const m = fakeMac(threeSims(), { hangOn: "bootstatus A" });
  await assert.rejects(
    capture(iosDeps(p, m, { execTimeoutMs: 500, bootTimeoutMs: 100 }), {}),
    /Capture failed for 1 of 2 combination\(s\):\n {2}iPhone 17e: xcrun simctl bootstatus A -b timed out after 0\.1 s\nCaptured and kept: \S+ \(iPhone 17 Pro\)/,
  );
  assert.deepEqual(sims(m, "shutdown"), ["A", "B"], "the hung one is shut down, then the next device still runs");
  assert.ok(m.sims.every((x) => !x.booted));
  assert.equal(m.maxUp, 1);
});

test("a hung Maestro flow times out; Maestro is closed and the device shut down", async () => {
  const p = await project("iPhone 17e");
  const m = fakeMac(threeSims(), { hangRunOn: "A" });
  await assert.rejects(capture(iosDeps(p, m, { flowTimeoutMs: 100 }), {}), /Maestro flow up to "home" timed out after 0\.1 s/);
  assert.equal(m.closed, 1);
  assert.deepEqual(sims(m, "shutdown"), ["A"]);
});

test("a failing flow shuts the device down, skips that device's other variants, and the batch is then unusable", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]', "variants: [dark]");
  const m = fakeMac(threeSims(), { failRunOn: "A" });
  await assert.rejects(capture(iosDeps(p, m), {}), /Capture failed for 2 of 4 combination\(s\):\n {2}iPhone 17e: flow failed\n {2}iPhone 17e · dark: skipped, iPhone 17e failed\nCaptured and kept: /);
  assert.deepEqual(sims(m, "shutdown"), ["A", "B"]);
  assert.equal(m.closed, 3, "every opened session was closed");
  // The unfinished run and the missing combinations mean no default run: a gate never passes on part of a matrix.
  await assert.rejects(p.store.latestBatch(), /did not finish/);
});

test("never boots a second device while one lookci booted is still up", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]');
  const m = fakeMac(threeSims(), { failShutdown: "A" });
  await assert.rejects(
    capture(iosDeps(p, m), {}),
    /iPhone 17e: could not shut down: .*busy\n {2}iPhone 17 Pro: not booted, iPhone 17e is still up/,
  );
  assert.deepEqual(sims(m, "boot"), ["A"]);
  assert.equal(m.maxUp, 1);
});

test("two captures started together run one after the other", async () => {
  const p = await project("iPhone 17e");
  const m = fakeMac(threeSims());
  await Promise.all([capture(iosDeps(p, m), {}), capture(iosDeps(p, m), {})]);
  assert.deepEqual(m.calls.filter((c) => /simctl (boot|shutdown) /.test(c)).map((c) => c.split(" ")[2]), ["boot", "shutdown", "boot", "shutdown"]);
});

// --- Android ---

type Emu = { avd: string; serial: string; up: boolean };
type DroidOpts = { running?: string[]; neverAppears?: string; neverBoots?: string; failKill?: string };

function fakeDroids(avds: string[], opts: DroidOpts = {}) {
  const emus: Emu[] = avds.map((avd, i) => ({ avd, serial: `emulator-${5554 + 2 * i}`, up: opts.running?.includes(avd) ?? false }));
  const calls: string[] = [];
  const started: string[] = [];
  const killedProcess: string[] = [];
  let maxUp = 0;
  const exec: Exec = async (cmd, args) => {
    const a = args.join(" ");
    calls.push(a);
    await Promise.resolve();
    const emu = emus.find((e) => args[0] === "-s" && e.serial === args[1]);
    if (a === "devices") return "List of devices attached\n" + emus.filter((e) => e.up).map((e) => `${e.serial}\tdevice\n`).join("") + "\n";
    if (a.endsWith("emu avd name")) return `${emu!.avd}\r\nOK\r\n`;
    if (a.endsWith("emu kill")) {
      if (emu!.avd === opts.failKill) throw new Error("adb emu kill failed");
      emu!.up = false;
    }
    if (a.endsWith("getprop sys.boot_completed")) return emu!.avd === opts.neverBoots ? "0\n" : "1\n";
    if (a.endsWith("shell getprop")) return props;
    if (a.endsWith("shell wm density")) return "Physical density: 420\n";
    if (args.includes("pull")) await writeFile(args.at(-1)!, png(10, 10, [255, 255, 255]));
    return "";
  };
  const startEmulator = (argv: string[]) => {
    const avd = argv[1]!;
    started.push(avd);
    maxUp = Math.max(maxUp, emus.filter((e) => e.up).length + 1);
    if (avd !== opts.neverAppears) emus.find((e) => e.avd === avd)!.up = true;
    return () => void killedProcess.push(avd);
  };
  const openMaestro: OpenMaestro = async () => ({ async run() {}, hierarchy: async () => androidTree, async close() {} });
  return { exec, startEmulator, openMaestro, calls, started, killedProcess, emus, get maxUp() { return maxUp; } };
}

const droidDeps = (p: Awaited<ReturnType<typeof project>>, f: ReturnType<typeof fakeDroids>, more = {}) =>
  ({ config: p.config, store: p.store, exec: f.exec, openMaestro: f.openMaestro, startEmulator: f.startEmulator, sleep: () => new Promise<void>((r) => setTimeout(r, 1)), cwd: p.dir, ...more });
const androidApp = "app: { android: { apk: build/app.apk, package: com.example.demo } }";
const kills = (f: ReturnType<typeof fakeDroids>) => f.calls.filter((c) => c.endsWith("emu kill")).map((c) => c.split(" ")[1]);

test("android matrix: AVDs one at a time, each started headless and killed before the next; one already running is left alone", async () => {
  const p = await project("[Pixel_9, Pixel_Tablet, Owner_AVD]", "", androidApp);
  const f = fakeDroids(["Pixel_9", "Pixel_Tablet", "Owner_AVD"], { running: ["Owner_AVD"] });
  const s = await capture(droidDeps(p, f), {});
  assert.deepEqual(f.started, ["Pixel_9", "Pixel_Tablet"]);
  assert.deepEqual(kills(f), ["emulator-5554", "emulator-5556"]);
  assert.equal(f.maxUp, 2, "the owner's emulator plus at most one of ours");
  assert.deepEqual(f.emus.map((e) => e.up), [false, false, true]);
  assert.deepEqual(s.runs!.map((r) => r.label), ["Pixel_9", "Pixel_Tablet", "Owner_AVD"]);
  assert.equal(new Set((await Promise.all(s.runs!.map((r) => p.store.readRun(r.runId)))).map((r) => r.fingerprintId)).size, 3);
});

test("android variants: largeText is font_scale 1.3 and in the fingerprint, dark is uimode night", async () => {
  const p = await project("{ avd: Pixel_9, fontScale: 1 }", "variants: [largeText, dark]", androidApp);
  const f = fakeDroids(["Pixel_9"]);
  const s = await capture(droidDeps(p, f), {});
  const scales = f.calls.filter((c) => c.includes("put system font_scale")).map((c) => c.split(" ").at(-1));
  assert.deepEqual(scales, ["1", "1.3", "1"]);
  const night = f.calls.filter((c) => /uimode night (yes|no)$/.test(c)).map((c) => c.split(" ").at(-1));
  assert.deepEqual(night, ["no", "no", "yes"]);
  const fps = (await Promise.all(s.runs!.map((r) => p.store.readRun(r.runId)))).map((r) => r.fingerprint);
  assert.deepEqual(fps.map((x) => x.platform === "android" && [x.fontScale, x.variant]), [[1, undefined], [1.3, "largeText"], [1, "dark"]]);
  assert.equal(f.started.length, 1);
  assert.equal(kills(f).length, 1);
});

test("android: an emulator that never finishes booting is killed by serial", async () => {
  const p = await project("Pixel_9", "", androidApp);
  const f = fakeDroids(["Pixel_9"], { neverBoots: "Pixel_9" });
  await assert.rejects(capture(droidDeps(p, f, { bootTimeoutMs: 30 }), {}), /Emulator "Pixel_9" \(emulator-5554\) did not finish booting within 0\.03 s/);
  assert.deepEqual(kills(f), ["emulator-5554"]);
  assert.equal(f.emus[0]!.up, false);
});

test("android: an emulator that never shows up in adb has its process killed", async () => {
  const p = await project("Pixel_9", "", androidApp);
  const f = fakeDroids(["Pixel_9"], { neverAppears: "Pixel_9" });
  await assert.rejects(capture(droidDeps(p, f, { bootTimeoutMs: 30 }), {}), /did not appear/);
  assert.deepEqual(f.killedProcess, ["Pixel_9"]);
});

test("android: when an emulator will not die, the next AVD is never started", async () => {
  const p = await project("[Pixel_9, Pixel_Tablet]", "", androidApp);
  const f = fakeDroids(["Pixel_9", "Pixel_Tablet"], { failKill: "Pixel_9" });
  await assert.rejects(capture(droidDeps(p, f), {}), /Pixel_9: could not shut down: .*\n {2}Pixel_Tablet: not booted, Pixel_9 is still up/);
  assert.deepEqual(f.started, ["Pixel_9"]);
});

test("android: every adb command gets a timeout", async () => {
  const p = await project("Pixel_9", "", androidApp);
  const f = fakeDroids(["Pixel_9"]);
  const seen: (number | undefined)[] = [];
  const exec: Exec = (cmd, args, o) => (seen.push(o?.timeoutMs), f.exec(cmd, args, o));
  await capture(droidDeps(p, f, { exec, execTimeoutMs: 4000, bootTimeoutMs: 8000 }), {});
  assert.ok(seen.length > 10 && seen.every((ms) => ms === 4000 || ms === 8000), String(seen));
});

// --- Gate round 1 ---

const DRIVER = "dev.mobile.maestro-driver-iosUITests.xctrunner";

/** A fake Mac where opening Maestro on a simulator starts its driver, which keeps the fixed port until it is terminated or the simulator shuts down. */
function withDrivers(m: ReturnType<typeof fakeMac>, opts: { immortal?: boolean } = {}) {
  const drivers = new Set<string>();
  const exec: Exec = async (cmd, args, o) => {
    const line = [cmd, ...args].join(" ");
    const owner = /^xcrun simctl spawn (\S+) launchctl list$/.exec(line)?.[1];
    if (owner) return m.exec(cmd, args, o).then(() => (drivers.has(owner) ? `123\t0\tUIKitApplication:${DRIVER}[ab]\n` : ""));
    if (cmd === "lsof") return m.exec(cmd, args, o).then(() => (drivers.size ? "123\n" : ""));
    if (args[0] === "simctl" && args[1] === "terminate" && !opts.immortal) drivers.delete(args[2]!);
    if (args[0] === "simctl" && args[1] === "shutdown") drivers.delete(args[2]!);
    return m.exec(cmd, args, o);
  };
  const openMaestro: OpenMaestro = async (udid, o) => (drivers.add(udid), m.openMaestro(udid, o));
  return { exec, openMaestro };
}

test("iOS matrix: Maestro's driver is stopped on a simulator the owner booted, so the next device's port check passes", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]');
  const all = threeSims();
  all[0]!.booted = true; // the owner's: lookci never shuts it down, so only a terminate frees port 22087
  const m = fakeMac(all);
  const d = withDrivers(m);
  const s = await capture(iosDeps(p, m, { exec: d.exec, openMaestro: d.openMaestro }), {});
  assert.equal(s.runs?.length, 2);
  assert.ok(m.calls.includes(`xcrun simctl terminate A ${DRIVER}`), m.calls.join("\n"));
  assert.ok(m.calls.indexOf(`xcrun simctl terminate A ${DRIVER}`) < m.calls.indexOf("xcrun simctl boot B"));
  assert.equal(all[0]!.booted, true);
});

test("iOS matrix: a driver that keeps the port after terminate is reported, not retried forever, and the next device is not captured against it", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]');
  const all = threeSims();
  all[0]!.booted = true;
  const m = fakeMac(all);
  const d = withDrivers(m, { immortal: true });
  await assert.rejects(
    capture(iosDeps(p, m, { exec: d.exec, openMaestro: d.openMaestro, execTimeoutMs: 20, sleep: async () => {} }), {}),
    /iPhone 17e: could not restore settings: .*still holds port 22087[\s\S]*iPhone 17 Pro: .*another booted simulator "iPhone 17e"/,
  );
});

test("iOS: appearance and text size go back to what they were before, even when the flow failed, before the device is shut down", async () => {
  const p = await project("iPhone 17e", "variants: [largeText]");
  const m = fakeMac(threeSims(), { failRunOn: "A" });
  const exec: Exec = async (cmd, args, o) => {
    const prior = args.join(" ").match(/^simctl ui A (appearance|content_size)$/)?.[1];
    if (prior) return m.exec(cmd, args, o).then(() => (prior === "appearance" ? "dark\n" : "extra-large\n"));
    return m.exec(cmd, args, o);
  };
  await assert.rejects(capture(iosDeps(p, m, { exec }), {}), /flow failed/);
  const restoreLook = m.calls.indexOf("xcrun simctl ui A appearance dark");
  const restoreSize = m.calls.indexOf("xcrun simctl ui A content_size extra-large");
  assert.ok(restoreLook > m.calls.lastIndexOf("xcrun simctl ui A appearance light"), "after the last pin");
  assert.ok(restoreSize > 0 && restoreSize < m.calls.indexOf("xcrun simctl shutdown A"), m.calls.join("\n"));
});

test("android: font scale, night mode, app locale and demo mode go back to what they were, even when the flow failed, before the emulator is killed", async () => {
  const p = await project("Pixel_9", "variants: [largeText]", androidApp);
  const f = fakeDroids(["Pixel_9"]);
  const exec: Exec = async (cmd, args, o) => {
    const a = args.join(" ");
    const out = a.endsWith("settings get system font_scale") ? "1.15\n"
      : a.endsWith("cmd uimode night") ? "Night mode: yes\n"
      : a.includes("get-app-locales") ? "Locales for com.example.demo for user 0 are [fr-FR]\n"
      : a.endsWith("settings get global sysui_demo_allowed") ? "null\n"
      : undefined;
    if (out === undefined) return f.exec(cmd, args, o);
    f.calls.push(a);
    return out;
  };
  const openMaestro: OpenMaestro = async () => ({ async run() { throw new Error("flow failed"); }, hierarchy: async () => androidTree, async close() {} });
  await assert.rejects(capture(droidDeps(p, f, { exec, openMaestro }), {}), /Pixel_9: flow failed\n {2}Pixel_9 · largeText: skipped, Pixel_9 failed/);
  const at = f.calls.indexOf("-s emulator-5554 shell cmd uimode night yes");
  assert.deepEqual(f.calls.slice(at, at + 5), [
    "-s emulator-5554 shell cmd uimode night yes",
    "-s emulator-5554 shell settings put system font_scale 1.15",
    "-s emulator-5554 shell cmd locale set-app-locales com.example.demo --locales fr-FR",
    "-s emulator-5554 shell am broadcast -a com.android.systemui.demo -e command exit",
    "-s emulator-5554 shell settings delete global sysui_demo_allowed",
  ]);
  assert.ok(at > f.calls.lastIndexOf("-s emulator-5554 shell cmd uimode night no"), "after the last pin");
  assert.ok(at < f.calls.indexOf("-s emulator-5554 emu kill"));
});

test("the failure count is per combination: a device that fails to prepare skips all of its variants, each named", async () => {
  const p = await project("Pixel_9", "variants: [largeText, dark]", androidApp);
  const f = fakeDroids(["Pixel_9"], { neverBoots: "Pixel_9" });
  await assert.rejects(
    capture(droidDeps(p, f, { bootTimeoutMs: 30 }), {}),
    /Capture failed for 3 of 3 combination\(s\):\n {2}Pixel_9: .*did not finish booting[\s\S]*\n {2}Pixel_9 · largeText: skipped, Pixel_9 failed\n {2}Pixel_9 · dark: skipped, Pixel_9 failed$/,
  );
});

test("a device that could not be shut down names every variant of the devices left uncaptured", async () => {
  const p = await project('["iPhone 17e", "iPhone 17 Pro"]', "variants: [dark]");
  const m = fakeMac(threeSims(), { failShutdown: "A" });
  await assert.rejects(
    capture(iosDeps(p, m), {}),
    /Capture failed for 2 of 4 combination\(s\):\n {2}iPhone 17e: could not shut down: .*\n {2}iPhone 17 Pro: not booted, .*\n {2}iPhone 17 Pro · dark: not booted, /,
  );
});

test("killProcessGroup kills the launcher's children too and returns once the group is gone", async () => {
  // Like `emulator` -> `qemu-system-*`: a launcher that is not the process doing the work.
  const child = spawn("sh", ["-c", "sleep 60 & wait"], { detached: true, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 150));
  process.kill(-child.pid!, 0); // the group is alive
  await killProcessGroup(child.pid!);
  assert.throws(() => process.kill(-child.pid!, 0), { code: "ESRCH" });
  await killProcessGroup(child.pid!); // already gone is fine
});
