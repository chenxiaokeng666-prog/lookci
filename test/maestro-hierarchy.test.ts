import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { auditA11y, flatten } from "../src/a11y.ts";
import { fromMaestroHierarchy } from "../src/maestro-hierarchy.ts";
import { maskRects } from "../src/store.ts";

test("maps real Maestro MCP inspect_screen output (iOS Settings home): normalizes root frame, strips status bar, detects textfield", async () => {
  const raw = await readFile(new URL("./fixtures/maestro-inspect-settings-home.json", import.meta.url), "utf8");
  const tree = fromMaestroHierarchy(raw);
  assert.deepEqual(tree.frame, { x: 0, y: 0, width: 390, height: 844 });
  const els = flatten(tree);
  assert.ok(els.some((e) => e.label === "General" && e.id === "com.apple.settings.general"));
  assert.ok(els.some((e) => e.role === "textfield" && e.label === "Search"));
  // Live wall-clock status bar overlay must be stripped (simctl status_bar override does not override a11y clock).
  assert.ok(!els.some((e) => /^\d{1,2}:\d{2}$/.test(e.label ?? "")), "status bar clock leaked into tree");
  assert.ok(!els.some((e) => e.label === "100% battery power" || e.label === "Mobile Service"));
  // Scale calculation for masks works (1170 / 390 = 3x).
  const rects = maskRects(tree, new Set(["com.apple.settings.general"]), 1170);
  assert.equal(rects.length, 1);
  assert.equal(rects[0]!.x, 16 * 3);
  assert.equal(rects[0]!.width, 358 * 3);
});

test("maps real Maestro MCP inspect_screen output (Accessibility): preserves BackButton and catches truncated link", async () => {
  const raw = await readFile(new URL("./fixtures/maestro-inspect-settings-accessibility.json", import.meta.url), "utf8");
  const tree = fromMaestroHierarchy(raw);
  assert.deepEqual(tree.frame, { x: 0, y: 0, width: 390, height: 844 });
  const els = flatten(tree);
  assert.ok(els.some((e) => e.id === "BackButton" && e.label === "Settings"));
  assert.ok(!els.some((e) => /^\d{1,2}:\d{2}$/.test(e.label ?? "")));
  const findings = auditA11y(tree);
  assert.ok(findings.some((f) => f.rule === "truncated" && f.element.label?.includes("Learn")));
});

test("maps real Maestro CLI `maestro hierarchy` output: derives root frame from app child and strips status bar", async () => {
  const raw = await readFile(new URL("./fixtures/maestro-hierarchy-cli-motion.json", import.meta.url), "utf8");
  const tree = fromMaestroHierarchy("maestro log line\n" + raw);
  assert.deepEqual(tree.frame, { x: 0, y: 0, width: 390, height: 844 });
  const els = flatten(tree);
  assert.ok(els.some((e) => e.id === "REDUCE_MOTION" && e.label === "Reduce Motion"));
  assert.ok(!els.some((e) => /^\d{1,2}:\d{2}$/.test(e.label ?? "")), "CLI status bar clock leaked into tree");
  assert.ok(!els.some((e) => e.label === "100% battery power"));
});

test("keeps non-status-bar sibling overlays such as system alerts and strips iPad inset status bars", () => {
  const alertPayload = JSON.stringify({
    ui_schema: { platform: "ios" },
    elements: [
      { b: "[0,0][820,1180]", a11y: "MyApp", c: [{ b: "[16,100][200,140]", a11y: "Home" }] },
      { b: "[17,0][803,32]", c: [{ b: "[31,8][73,24]", a11y: "14:25" }] },
      { b: "[0,0][820,1180]", c: [{ b: "[200,440][620,620]", a11y: "Allow Notifications?" }] },
    ],
  });
  const els = flatten(fromMaestroHierarchy(alertPayload));
  assert.ok(els.some((e) => e.label === "Home"));
  assert.ok(els.some((e) => e.label === "Allow Notifications?"));
  assert.ok(!els.some((e) => e.label === "14:25"));
});

test("maps clickable nodes to button in both CLI and compact formats", () => {
  const cli = fromMaestroHierarchy(JSON.stringify({
    attributes: { bounds: "[0,0][390,844]" },
    children: [{ attributes: { accessibilityText: "Save", "resource-id": "save", bounds: "[300,60][374,104]" }, clickable: true, children: [] }],
  }));
  assert.deepEqual(cli.children?.[0], { role: "button", label: "Save", id: "save", frame: { x: 300, y: 60, width: 74, height: 44 } });

  const mcp = fromMaestroHierarchy(JSON.stringify({
    elements: [{ b: "[0,0][390,844]", c: [{ b: "[300,60][374,104]", a11y: "Save", rid: "save", clickable: true }] }],
  }));
  assert.deepEqual(mcp.children?.[0], { role: "button", label: "Save", id: "save", frame: { x: 300, y: 60, width: 74, height: 44 } });
});

test("garbage input is a clear error", () => {
  assert.throws(() => fromMaestroHierarchy("Error: no device"), /maestro hierarchy/);
});

test("malformed bounds become an empty frame, never NaN", () => {
  for (const bounds of ["[..,1][2,3]", "[1.2.3,0][4,4]"]) {
    assert.deepEqual(fromMaestroHierarchy(JSON.stringify({ attributes: { bounds } })).frame, { x: 0, y: 0, width: 0, height: 0 });
  }
});

test("log lines with braces (including unmatched `{` and braces inside strings) before and after JSON are ignored", () => {
  const json = JSON.stringify({ attributes: { bounds: "[0,0][10,20]", text: "Hi {there} \"}\"" } });
  const noise = Array.from({ length: 500 }, (_, i) => `log {${i}}`).join("\n");
  const t = fromMaestroHierarchy(`Warning: unmatched {\n${noise}\n${json}\nUpdate available {v2}\n`);
  assert.equal(t.label, 'Hi {there} "}"');
  assert.equal(t.frame.height, 20);
});

test("a JSON log line before the tree is not mistaken for the tree; truncated output is an error", () => {
  const json = JSON.stringify({ attributes: { text: "Hi" }, children: [] }, null, 2);
  assert.equal(fromMaestroHierarchy(`{"level":"info"}\nConfig: {}\n${json}\n`).label, "Hi");
  assert.throws(() => fromMaestroHierarchy(json.slice(0, -2)), /maestro hierarchy/);
});

test("an object with a wrongly shaped attributes, children, or elements field is not the tree", () => {
  const tree = '{\n  "attributes": { "text": "Hi", "bounds": "[0,0][10,10]" },\n  "children": []\n}';
  for (const log of ['{"attributes": null}', '{"children": 3}', '{"children": ["x"]}', '{"children": [null]}', '{"elements": "bad"}', '{"elements": [null]}']) {
    assert.equal(fromMaestroHierarchy(`${log}\n${tree}`).label, "Hi", log);
    assert.throws(() => fromMaestroHierarchy(log), /Could not read/, log);
  }
});

test("non-string attribute values are dropped, never stored on the tree", () => {
  const n = fromMaestroHierarchy('{"attributes": {"text": 123, "resource-id": {}, "value": true, "bounds": ["[0,0][10,10]"]}, "children": []}');
  assert.deepEqual(n, { role: "other", frame: { x: 0, y: 0, width: 0, height: 0 } });
  const c = fromMaestroHierarchy('{"elements": [{"txt": 123, "rid": {}, "val": true, "b": ["[0,0][10,10]"], "hint": 9}]}');
  assert.deepEqual(c, { role: "other", frame: { x: 0, y: 0, width: 0, height: 0 } });
});
