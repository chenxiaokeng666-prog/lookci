import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, type Exec } from "../src/capture.ts";
import { parseConfig } from "../src/config.ts";
import type { OpenMaestro } from "../src/maestro.ts";
import { openStore } from "../src/store.ts";
import { png } from "./helpers.ts";

const simList = {
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [{ udid: "U1", name: "iPhone 16", state: "Shutdown", isAvailable: true }],
  },
};
const hierarchy = JSON.stringify({
  ui_schema: { platform: "ios" },
  elements: [{ b: "[0,0][10,10]", a11y: "App", c: [] }],
});

/** Fake Mac: records every simctl/git/maestro call and answers deterministically. */
function fakeMac(changedFiles = "", opts: { failRun?: boolean; sims?: unknown; launchctl?: Record<string, string | Error> } = {}) {
  const calls: string[] = [];
  let closed = 0;
  const exec: Exec = async (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    const a = args.join(" ");
    if (cmd === "xcrun" && a.startsWith("simctl list")) return JSON.stringify(opts.sims ?? simList);
    if (cmd === "xcrun" && a.startsWith("simctl spawn ")) {
      const out = opts.launchctl?.[args[2]!] ?? "";
      if (out instanceof Error) throw out;
      return out;
    }
    if (cmd === "xcrun" && a.includes(" io ")) await writeFile(args.at(-1)!, png(10, 10, [255, 255, 255]));
    if (cmd === "xcodebuild") return "Xcode 16.2\nBuild version 16C5032a\n";
    if (cmd === "sw_vers") return "15.2\n";
    if (cmd === "git" && args.includes("diff")) return changedFiles.replaceAll("\n", "\0");
    return "";
  };
  const openMaestro: OpenMaestro = async (udid) => {
    calls.push(`maestro.open ${udid}`);
    return {
      async run(yaml) {
        calls.push(`maestro.run ${yaml.split("\n").length}lines`);
        if (opts.failRun) throw new Error("flow failed");
      },
      async hierarchy() {
        calls.push("maestro.hierarchy");
        return hierarchy;
      },
      async close() {
        closed++;
        calls.push("maestro.close");
      },
    };
  };
  return { exec, openMaestro, calls, get closed() { return closed; } };
}

async function project(yml = "") {
  const dir = await mkdtemp(join(tmpdir(), "lookci-cap-"));
  await mkdir(join(dir, "flows"));
  await writeFile(join(dir, "flows", "settings.yaml"), "appId: x\n---\n- launchApp\n- takeScreenshot: settings\n- tapOn: Edit\n- takeScreenshot: settings-edit\n");
  await writeFile(join(dir, "flows", "home.yml"), "appId: x\n---\n- launchApp\n- takeScreenshot: home\n");
  const config = parseConfig(`version: 1
app: { ios: build/App.app }
flows: flows
device: { ios: { name: iPhone 16 } }
${yml}`);
  return { dir, config, store: openStore(join(dir, ".lookci")) };
}

test("captures every screen: boots, pins determinism, reuses one Maestro session, stores png + tree", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  const s = await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, {});
  assert.deepEqual(s.screens.map((x) => x.key).sort(), ["home", "settings", "settings-edit"]);
  assert.ok(s.screens.every((x) => x.stable));
  assert.ok(mac.calls.includes("xcrun simctl boot U1"));
  assert.ok(mac.calls.some((c) => c.startsWith("xcrun simctl status_bar U1 override")));
  assert.ok(mac.calls.includes(`xcrun simctl install U1 ${join(dir, "build/App.app")}`));
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro.open")).length, 1);
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro.run")).length, 3);
  // No masks configured → 1 hierarchy dump per screen (after settle), never 2.
  assert.equal(mac.calls.filter((c) => c === "maestro.hierarchy").length, 3);
  assert.equal(mac.closed, 1);
  const run = await store.readRun(s.runId);
  assert.equal(run.partial, false);
  assert.ok(run.fingerprint.platform === "ios" && run.fingerprint.xcode === "16.2");
  assert.match((await readFile(join(store.root, "runs", s.runId, "settings.a11y.json"), "utf8")), /"width": 10/);
});

test("dumps pre-settle hierarchy only when masks are configured", async () => {
  const { dir, config, store } = await project("determinism: { masks: [clock] }");
  const mac = fakeMac();
  await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { screens: ["home"] });
  assert.equal(mac.calls.filter((c) => c === "maestro.hierarchy").length, 2);
});

test("two appearances give name and name@dark keys", async () => {
  const { dir, config, store } = await project("determinism: { appearance: [light, dark] }");
  const mac = fakeMac();
  const s = await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { screens: ["home"] });
  assert.deepEqual(s.screens.map((x) => x.key), ["home", "home@dark"]);
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro.open")).length, 1);
  assert.equal(mac.closed, 1);
});

test("selective capture skips other flows and stops after the last wanted segment", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  const s = await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { screens: ["settings"] });
  assert.deepEqual(s.screens.map((x) => x.key), ["settings"]);
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro.run")).length, 1);
  assert.equal((await store.readRun(s.runId)).partial, true);
});

test("affectedSince maps changed files to screens; unknown screens are an error", async () => {
  const { dir, config, store } = await project(`affected: { "src/settings/**": [settings-edit] }`);
  const mac = fakeMac("src/settings/Edit.tsx\n");
  const s = await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { affectedSince: "main" });
  assert.deepEqual(s.screens.map((x) => x.key), ["settings-edit"]);
  const m2 = fakeMac();
  await assert.rejects(capture({ config, store, exec: m2.exec, openMaestro: m2.openMaestro, cwd: dir }, { screens: ["nope"] }), /Unknown screen.*home, settings, settings-edit/);
  const m3 = fakeMac("README.md\n");
  await assert.rejects(capture({ config, store, exec: m3.exec, openMaestro: m3.openMaestro, cwd: dir }, { affectedSince: "main" }), /No screens are mapped/);
});

test("a git ref that looks like an option is rejected; refs are passed after --end-of-options", async () => {
  const { dir, config, store } = await project(`affected: { "src/settings/**": [settings-edit] }`);
  const mac = fakeMac("src/settings/Edit.tsx\n");
  await assert.rejects(capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { affectedSince: "--output=/tmp/x" }), /Invalid git ref/);
  assert.ok(!mac.calls.some((c) => c.startsWith("git")));
  await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { affectedSince: "main" });
  assert.ok(mac.calls.some((c) => c.endsWith(" diff -z --name-only --relative --end-of-options main --")));
});

test("the same screen name in two flow files is an error", async () => {
  const { dir, config, store } = await project();
  await writeFile(join(dir, "flows", "again.yaml"), "appId: x\n---\n- takeScreenshot: home\n");
  const mac = fakeMac();
  await assert.rejects(capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, {}), /duplicate screen name "home"/);
});

test("a run is the default run only once capture finished, and Maestro session always closes on failure", async () => {
  const { dir, config, store } = await project();
  const okMac = fakeMac();
  const s = await capture({ config, store, exec: okMac.exec, openMaestro: okMac.openMaestro, cwd: dir }, {});
  assert.equal((await store.readRun()).runId, s.runId);
  const broken = fakeMac("", { failRun: true });
  await assert.rejects(capture({ config, store, exec: broken.exec, openMaestro: broken.openMaestro, cwd: dir }, {}), /flow failed/);
  assert.equal(broken.closed, 1);
  // The failed capture is newest, so there is no default run until a capture finishes; an explicit id still works.
  await assert.rejects(store.readRun(), /latest capture .* did not finish/);
  assert.equal((await store.readRun(s.runId)).runId, s.runId);
});

test("git runs in the project dir and reads NUL-separated paths", async () => {
  const { dir, config, store } = await project('affected:\n  "src/é/**": [home]');
  const mac = fakeMac("src/é/a.ts\n");
  const s = await capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { affectedSince: "main" });
  assert.deepEqual(s.screens.map((x) => x.key), ["home"]);
  assert.ok(mac.calls.some((c) => c.startsWith(`git -C ${dir} diff -z `)), mac.calls.join("\n"));
  assert.ok(mac.calls.some((c) => c.startsWith(`git -C ${dir} ls-files -z `)));
});

test("empty selections and flows without screenshots fail before touching the simulator", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  await assert.rejects(capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { screens: [] }), /screens/);
  await assert.rejects(capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, { affectedSince: " " }), /Invalid git ref/);
  await writeFile(join(dir, "flows", "settings.yaml"), "appId: x\n---\n- launchApp\n");
  await writeFile(join(dir, "flows", "home.yml"), "appId: x\n---\n- launchApp\n");
  await assert.rejects(capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, {}), /takeScreenshot/);
  assert.deepEqual(mac.calls.filter((c) => c.startsWith("xcrun") || c.startsWith("maestro")), []);
});

test("a Maestro driver left on another booted simulator fails fast: it owns port 22087, so taps would hit the wrong device", async () => {
  const { dir, config, store } = await project();
  const sims = {
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
        { udid: "U1", name: "iPhone 16", state: "Booted", isAvailable: true },
        { udid: "U2", name: "iPhone 16e", state: "Booted", isAvailable: true },
        { udid: "U3", name: "iPad", state: "Booted", isAvailable: true },
        { udid: "U4", name: "iPhone 15", state: "Booted", isAvailable: true },
      ],
      "com.apple.CoreSimulator.SimRuntime.watchOS-11-2": [{ udid: "W1", name: "Apple Watch", state: "Booted", isAvailable: true }],
    },
  };
  const driver = "123\t0\tUIKitApplication:dev.mobile.maestro-driver-iosUITests.xctrunner[ab12][rb-legacy]\n";
  const mac = fakeMac("", { sims, launchctl: { U2: driver, U3: "1\t0\tcom.apple.Preferences\n" } });
  await assert.rejects(
    capture({ config, store, exec: mac.exec, openMaestro: mac.openMaestro, cwd: dir }, {}),
    /another booted simulator "iPhone 16e" \(U2\)[\s\S]*xcrun simctl terminate U2 dev\.mobile\.maestro-driver-iosUITests\.xctrunner/,
  );
  assert.ok(!mac.calls.some((c) => c.startsWith("maestro.open") || c.includes("simctl install")), mac.calls.join("\n"));
  await assert.rejects(store.readRun(), /No finished runs/);

  // Fine: the driver on the target itself (Maestro reuses it), a stopped driver job (PID "-"),
  // a simulator whose launchctl fails, and non-iOS simulators (never asked).
  const stopped = "-\t0\tUIKitApplication:dev.mobile.maestro-driver-iosUITests.xctrunner[ab12][rb-legacy]\n";
  const own = fakeMac("", { sims, launchctl: { U1: driver, U3: stopped, U4: new Error("launchctl: boom"), W1: driver } });
  const s = await capture({ config, store, exec: own.exec, openMaestro: own.openMaestro, cwd: dir }, {});
  assert.equal((await store.readRun()).runId, s.runId);
  assert.ok(!own.calls.some((c) => c.includes("spawn W1")), own.calls.join("\n"));
});
