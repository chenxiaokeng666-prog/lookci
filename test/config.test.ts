import { test } from "node:test";
import assert from "node:assert/strict";
import { affectedScreens, parseConfig } from "../src/config.ts";

const minimal = `
version: 1
app: { ios: build/App.app }
flows: .maestro
device: { ios: { name: iPhone 16 } }
`;

test("minimal config gets deterministic defaults", () => {
  const c = parseConfig(minimal);
  assert.equal(c.app.ios, "build/App.app");
  assert.deepEqual(c.determinism, { locale: "en_US", appearance: ["light"], reduceMotion: true, masks: [], tolerance: 0 });
  assert.deepEqual(c.affected, {});
  assert.equal(c.mode, "yolo", "D20: YOLO is the default");
  assert.deepEqual(c.style, { allow: [] });
});

test("mode and style.allow are validated: review mode, named allowances, nothing else", () => {
  const c = parseConfig(minimal + "mode: review\nstyle: { allow: [emoji-icon, gradient] }\n");
  assert.equal(c.mode, "review");
  assert.deepEqual(c.style.allow, ["emoji-icon", "gradient"]);
  assert.throws(() => parseConfig(minimal + "mode: auto\n"), /mode/);
  assert.throws(() => parseConfig(minimal + "style: { allow: [''] }\n"), /style\.allow/);
  assert.throws(() => parseConfig(minimal + "style: { allow: emoji-icon }\n"), /style\.allow/);
  assert.throws(() => parseConfig(minimal + "style: { fixSuggestions: true }\n"), /fixSuggestions/); // unknown keys are typos, not silently ignored
});

test("appearance accepts a single value or a list", () => {
  const c = parseConfig(minimal + "determinism: { appearance: [light, dark] }\n");
  assert.deepEqual(c.determinism.appearance, ["light", "dark"]);
  assert.deepEqual(parseConfig(minimal + "determinism: { appearance: dark }\n").determinism.appearance, ["dark"]);
});

test("invalid config fails with the field path in the message", () => {
  assert.throws(() => parseConfig("version: 1\nflows: x\n"), /app/);
  assert.throws(() => parseConfig(minimal + "determinism: { tolerance: 2 }\n"), /determinism\.tolerance/);
  assert.throws(() => parseConfig(minimal + "timezone: UTC\n"), /timezone/); // unknown keys are typos, not silently ignored
  assert.throws(() => parseConfig(minimal.replace("version: 1", "version: 2")), /version/);
});

test("affected maps changed files to screens via globs", () => {
  const c = parseConfig(minimal + 'affected:\n  "src/screens/Settings/**": [settings, settings-edit]\n  "src/theme/**": [home]\n');
  assert.deepEqual(affectedScreens(c, ["src/screens/Settings/Row.tsx", "README.md"]), ["settings", "settings-edit"]);
  assert.deepEqual(affectedScreens(c, ["README.md"]), []);
});

test("D25: device.ios and device.android take a name, a list, or the object form; variants and timeouts have defaults", () => {
  const ios = (device: string) => parseConfig(minimal.replace("device: { ios: { name: iPhone 16 } }", `device: ${device}`)).device.ios!;
  assert.deepEqual(ios("{ ios: iPhone 17e }"), { name: "iPhone 17e" });
  assert.deepEqual(ios('{ ios: ["iPhone 17e", "iPhone 17 Pro"] }'), { name: ["iPhone 17e", "iPhone 17 Pro"] });
  assert.deepEqual(ios("{ ios: { name: [iPhone 17e, iPhone 17 Pro], runtime: iOS 26.0 } }"), { name: ["iPhone 17e", "iPhone 17 Pro"], runtime: "iOS 26.0" });
  const droid = (avd: string) => parseConfig(`version: 1\napp: { android: { apk: a.apk, package: com.example.app } }\nflows: f\ndevice: { android: ${avd} }\n`).device.android!;
  assert.deepEqual(droid("[Pixel_9, Pixel_Fold]"), { avd: ["Pixel_9", "Pixel_Fold"], timezone: "UTC", fontScale: 1 });
  assert.equal(droid("Pixel_9").avd, "Pixel_9");
  assert.throws(() => droid("[Pixel_9, '-x']"), /device\.android\.avd/);
  assert.throws(() => ios("{ ios: [] }"), /device\.ios/);
  assert.throws(() => ios("{ ios: [iPhone 17e, iPhone 17e] }"), /duplicate device/);
  const c = parseConfig(minimal);
  assert.deepEqual(c.variants, []);
  assert.deepEqual(c.timeouts, { exec: 60, boot: 240, flow: 300 });
});

test("D25: variants are largeText or dark, once each; timeouts are positive seconds", () => {
  assert.deepEqual(parseConfig(minimal + "variants: [largeText, dark, dark]\n").variants, ["largeText", "dark"]);
  assert.throws(() => parseConfig(minimal + "variants: [huge]\n"), /variants/);
  assert.equal(parseConfig(minimal + "timeouts: { boot: 90 }\n").timeouts.boot, 90);
  assert.throws(() => parseConfig(minimal + "timeouts: { exec: 0 }\n"), /timeouts\.exec/);
  assert.throws(() => parseConfig(minimal + "timeouts: { shutdown: 5 }\n"), /shutdown/);
});
