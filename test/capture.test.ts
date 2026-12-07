import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, type Exec } from "../src/capture.ts";
import { parseConfig } from "../src/config.ts";
import { openStore } from "../src/store.ts";
import { png } from "./helpers.ts";

const simList = {
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [{ udid: "U1", name: "iPhone 16", state: "Shutdown", isAvailable: true }],
  },
};
const hierarchy = JSON.stringify({ attributes: { bounds: "[0,0][10,10]" }, children: [] });

/** Fake Mac: records every command and answers like simctl / maestro / git would. */
function fakeMac(changedFiles = "") {
  const calls: string[] = [];
  const exec: Exec = async (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    const a = args.join(" ");
    if (cmd === "xcrun" && a.startsWith("simctl list")) return JSON.stringify(simList);
    if (cmd === "xcrun" && a.includes(" io ")) await writeFile(args.at(-1)!, png(10, 10, [255, 255, 255]));
    if (cmd === "xcodebuild") return "Xcode 16.2\nBuild version 16C5032a\n";
    if (cmd === "sw_vers") return "15.2\n";
    if (cmd === "maestro" && args.includes("hierarchy")) return hierarchy;
    if (cmd === "git" && args.includes("diff")) return changedFiles.replaceAll("\n", "\0");
    return "";
  };
  return { exec, calls };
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

test("captures every screen: boots, pins determinism, runs each segment, stores png + tree", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  const s = await capture({ config, store, exec: mac.exec, cwd: dir }, {});
  assert.deepEqual(s.screens.map((x) => x.key).sort(), ["home", "settings", "settings-edit"]);
  assert.ok(s.screens.every((x) => x.stable));
  assert.ok(mac.calls.includes("xcrun simctl boot U1"));
  assert.ok(mac.calls.some((c) => c.startsWith("xcrun simctl status_bar U1 override")));
  assert.ok(mac.calls.includes(`xcrun simctl install U1 ${join(dir, "build/App.app")}`));
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro --device U1 test")).length, 3);
  const run = await store.readRun(s.runId);
  assert.equal(run.partial, false);
  assert.equal(run.fingerprint.xcode, "16.2");
  assert.match((await readFile(join(store.root, "runs", s.runId, "settings.a11y.json"), "utf8")), /"width": 10/);
});

test("two appearances give name and name@dark keys", async () => {
  const { dir, config, store } = await project("determinism: { appearance: [light, dark] }");
  const s = await capture({ config, store, exec: fakeMac().exec, cwd: dir }, { screens: ["home"] });
  assert.deepEqual(s.screens.map((x) => x.key), ["home", "home@dark"]);
});

test("selective capture skips other flows and stops after the last wanted segment", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  const s = await capture({ config, store, exec: mac.exec, cwd: dir }, { screens: ["settings"] });
  assert.deepEqual(s.screens.map((x) => x.key), ["settings"]);
  assert.equal(mac.calls.filter((c) => c.startsWith("maestro --device U1 test")).length, 1);
  assert.equal((await store.readRun(s.runId)).partial, true);
});

test("affectedSince maps changed files to screens; unknown screens are an error", async () => {
  const { dir, config, store } = await project(`affected: { "src/settings/**": [settings-edit] }`);
  const s = await capture({ config, store, exec: fakeMac("src/settings/Edit.tsx\n").exec, cwd: dir }, { affectedSince: "main" });
  assert.deepEqual(s.screens.map((x) => x.key), ["settings-edit"]);
  await assert.rejects(capture({ config, store, exec: fakeMac().exec, cwd: dir }, { screens: ["nope"] }), /Unknown screen.*home, settings, settings-edit/);
  await assert.rejects(capture({ config, store, exec: fakeMac("README.md\n").exec, cwd: dir }, { affectedSince: "main" }), /No screens are mapped/);
});

test("a git ref that looks like an option is rejected; refs are passed after --end-of-options", async () => {
  const { dir, config, store } = await project(`affected: { "src/settings/**": [settings-edit] }`);
  const mac = fakeMac("src/settings/Edit.tsx\n");
  await assert.rejects(capture({ config, store, exec: mac.exec, cwd: dir }, { affectedSince: "--output=/tmp/x" }), /Invalid git ref/);
  assert.ok(!mac.calls.some((c) => c.startsWith("git")));
  await capture({ config, store, exec: mac.exec, cwd: dir }, { affectedSince: "main" });
  assert.ok(mac.calls.some((c) => c.endsWith(" diff -z --name-only --relative --end-of-options main --")));
});

test("the same screen name in two flow files is an error", async () => {
  const { dir, config, store } = await project();
  await writeFile(join(dir, "flows", "again.yaml"), "appId: x\n---\n- takeScreenshot: home\n");
  await assert.rejects(capture({ config, store, exec: fakeMac().exec, cwd: dir }, {}), /duplicate screen name "home"/);
});

test("a run is the default run only once capture finished", async () => {
  const { dir, config, store } = await project();
  const s = await capture({ config, store, exec: fakeMac().exec, cwd: dir }, {});
  assert.equal((await store.readRun()).runId, s.runId);
  const broken = fakeMac();
  const exec: Exec = async (cmd, args) => (cmd === "maestro" && args.includes("test") ? Promise.reject(new Error("flow failed")) : broken.exec(cmd, args));
  await assert.rejects(capture({ config, store, exec, cwd: dir }, {}), /flow failed/);
  assert.equal((await store.readRun()).runId, s.runId);
});

test("git runs in the project dir and reads NUL-separated paths", async () => {
  const { dir, config, store } = await project('affected:\n  "src/é/**": [home]');
  const mac = fakeMac("src/é/a.ts\n");
  const s = await capture({ config, store, exec: mac.exec, cwd: dir }, { affectedSince: "main" });
  assert.deepEqual(s.screens.map((x) => x.key), ["home"]);
  assert.ok(mac.calls.some((c) => c.startsWith(`git -C ${dir} diff -z `)), mac.calls.join("\n"));
  assert.ok(mac.calls.some((c) => c.startsWith(`git -C ${dir} ls-files -z `)));
});

test("empty selections and flows without screenshots fail before touching the simulator", async () => {
  const { dir, config, store } = await project();
  const mac = fakeMac();
  await assert.rejects(capture({ config, store, exec: mac.exec, cwd: dir }, { screens: [] }), /screens/);
  await assert.rejects(capture({ config, store, exec: mac.exec, cwd: dir }, { affectedSince: " " }), /Invalid git ref/);
  await writeFile(join(dir, "flows", "settings.yaml"), "appId: x\n---\n- launchApp\n");
  await writeFile(join(dir, "flows", "home.yml"), "appId: x\n---\n- launchApp\n");
  await assert.rejects(capture({ config, store, exec: mac.exec, cwd: dir }, {}), /takeScreenshot/);
  assert.deepEqual(mac.calls.filter((c) => c.startsWith("xcrun")), []);
});
