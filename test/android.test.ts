import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { bootArgs, determinismCommands, emulatorSerials, parseAvdName, parseDensity, parseGetprop, screenshotCommands } from "../src/android.ts";
import { parseConfig } from "../src/config.ts";
import { fingerprintId, type Fingerprint } from "../src/fingerprint.ts";

test("emulatorSerials: only online emulators, not phones or offline ones", () => {
  const out = "List of devices attached\nemulator-5554\tdevice\nemulator-5556\toffline\nR58M123\tdevice\n\n";
  assert.deepEqual(emulatorSerials(out), ["emulator-5554"]);
  assert.deepEqual(emulatorSerials("List of devices attached\n\n"), []);
});

test("parseAvdName reads the first line of `adb emu avd name` (CRLF, trailing OK)", () => {
  assert.equal(parseAvdName("Journaly_Dev\r\nOK\r\n"), "Journaly_Dev");
  assert.equal(parseAvdName("error: no emulators found\n"), undefined);
  assert.equal(parseAvdName(""), undefined);
});

test("bootArgs: headless, silent, no boot animation, pinned timezone", () => {
  assert.deepEqual(bootArgs("Journaly_Dev", "Europe/Paris"), ["-avd", "Journaly_Dev", "-no-window", "-no-audio", "-no-boot-anim", "-timezone", "Europe/Paris"]);
});

test("parseDensity: an override beats the physical density", () => {
  assert.equal(parseDensity("Physical density: 420\n"), 420);
  assert.equal(parseDensity("Physical density: 420\nOverride density: 560\n"), 560);
  assert.throws(() => parseDensity("nope"), /density/);
});

test("parseGetprop reads `[key]: [value]` lines", () => {
  assert.deepEqual(parseGetprop("[ro.build.version.sdk]: [36]\n[ro.product.cpu.abi]: [arm64-v8a]\n[empty]: []\n"), {
    "ro.build.version.sdk": "36",
    "ro.product.cpu.abi": "arm64-v8a",
    empty: "",
  });
});

test("determinism commands: appearance first, demo mode last (a night-mode change drops demo mode), everything addressed by serial", () => {
  const cmds = determinismCommands("emulator-5554", { appearance: "dark", locale: "fr_FR", timezone: "Europe/Paris", fontScale: 1.3, reduceMotion: true, package: "com.example.demo" });
  assert.ok(cmds.every((c) => c[0] === "-s" && c[1] === "emulator-5554"));
  const shell = cmds.map((c) => c.slice(2).join(" "));
  assert.equal(shell[0], "shell cmd uimode night yes");
  assert.deepEqual(shell.slice(1, 8), [
    "shell settings put global window_animation_scale 0",
    "shell settings put global transition_animation_scale 0",
    "shell settings put global animator_duration_scale 0",
    "shell settings put system font_scale 1.3",
    "shell cmd alarm set-timezone Europe/Paris",
    "shell cmd locale set-app-locales com.example.demo --locales fr-FR",
    "shell settings put global sysui_demo_allowed 1",
  ]);
  assert.equal(shell[8], "shell am broadcast -a com.android.systemui.demo -e command enter");
  assert.ok(shell.includes("shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941"));
  assert.ok(shell.at(-1)!.includes("command notifications -e visible false"));
});

test("reduceMotion false leaves animations at 1; light appearance is `night no`", () => {
  const cmds = determinismCommands("S", { appearance: "light", locale: "en_US", timezone: "UTC", fontScale: 1, reduceMotion: false, package: "a.b" }).map((c) => c.slice(2).join(" "));
  assert.equal(cmds[0], "shell cmd uimode night no");
  assert.ok(cmds.includes("shell settings put global animator_duration_scale 1"));
});

test("screenshotCommands: write on the device, then pull (exec returns text, not bytes)", () => {
  assert.deepEqual(screenshotCommands("S", "/tmp/o.png"), [
    ["-s", "S", "shell", "screencap", "-p", "/data/local/tmp/lookci-shot.png"],
    ["-s", "S", "pull", "/data/local/tmp/lookci-shot.png", "/tmp/o.png"],
  ]);
});

const android = `
version: 1
app: { android: { apk: build/app.apk, package: com.example.demo } }
flows: .maestro
device: { android: { avd: Pixel_9 } }
`;
const iosOnly = "version: 1\napp: { ios: build/App.app }\nflows: .maestro\ndevice: { ios: { name: iPhone 16 } }\n";

test("android config: strict schema with defaults", () => {
  const c = parseConfig(android);
  assert.deepEqual(c.app.android, { apk: "build/app.apk", package: "com.example.demo" });
  assert.deepEqual(c.device.android, { avd: "Pixel_9", timezone: "UTC", fontScale: 1 });
  assert.equal(c.app.ios, undefined);
  const both = parseConfig(
    iosOnly
      .replace("app: { ios: build/App.app }", "app: { ios: build/App.app, android: { apk: a.apk, package: com.example.demo } }")
      .replace("device: { ios: { name: iPhone 16 } }", "device: { ios: { name: iPhone 16 }, android: { avd: Pixel_9 } }"),
  );
  assert.ok(both.app.ios && both.app.android);
});

test("config needs at least one platform, and a device for every app", () => {
  assert.throws(() => parseConfig("version: 1\napp: {}\nflows: x\ndevice: {}\n"), /at least one/);
  assert.throws(() => parseConfig(android.replace("device: { android: { avd: Pixel_9 } }", "device: {}")), /device\.android/);
  assert.throws(() => parseConfig(iosOnly.replace("device: { ios: { name: iPhone 16 } }", "device: {}")), /device\.ios/);
});

test("android values reach `adb shell` and the emulator argv, so they are validated", () => {
  for (const bad of ["com.example; reboot", "demo", "com..x"]) {
    assert.throws(() => parseConfig(android.replace("com.example.demo", bad)), /app\.android\.package/, bad);
  }
  assert.throws(() => parseConfig(android.replace("Pixel_9", "-x")), /device\.android\.avd/);
  assert.throws(() => parseConfig(android.replace("avd: Pixel_9", "avd: Pixel_9, timezone: 'UTC; reboot'")), /timezone/);
  assert.throws(() => parseConfig(android.replace("avd: Pixel_9", "avd: Pixel_9, fontScale: 5")), /fontScale/);
  assert.equal(parseConfig(android.replace("avd: Pixel_9", "avd: Pixel_9, timezone: Europe/Paris, fontScale: 1.3")).device.android!.timezone, "Europe/Paris");
});

test("lookci capture --platform only takes ios or android", () => {
  const r = spawnSync(process.execPath, [new URL("../src/cli.ts", import.meta.url).pathname, "capture", "--platform", "windows"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--platform must be ios or android/);
});

const droid: Fingerprint = { platform: "android", device: "Pixel_9", api: "36", image: "google/sdk_gphone64_arm64/emu64a:16/BE2A", abi: "arm64-v8a", density: 420, fontScale: 1, tz: "UTC" };

test("android fingerprint: density, font scale, timezone, api and image each give a new id", () => {
  for (const key of Object.keys(droid) as (keyof typeof droid)[]) {
    const v = droid[key];
    assert.notEqual(fingerprintId({ ...droid, [key]: typeof v === "number" ? v + 1 : v + "x" } as Fingerprint), fingerprintId(droid), key);
  }
});

test("the same device name on two platforms never shares an id (cross-platform compares are refused)", () => {
  const ios: Fingerprint = { platform: "ios", device: "Pixel_9", runtime: "36", xcode: "16", macos: "15", arch: "arm64" };
  assert.notEqual(fingerprintId(ios), fingerprintId(droid));
});
