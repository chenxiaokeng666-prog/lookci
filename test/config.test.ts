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
