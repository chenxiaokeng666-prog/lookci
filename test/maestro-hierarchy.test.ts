import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fromMaestroHierarchy } from "../src/maestro-hierarchy.ts";

test("maps the (assumed, pre-S1) Maestro hierarchy into the normalized tree", async () => {
  const raw = await readFile(new URL("./fixtures/maestro-hierarchy-assumed.json", import.meta.url), "utf8");
  const tree = fromMaestroHierarchy("maestro log line\n" + raw);
  assert.deepEqual(tree.frame, { x: 0, y: 0, width: 390, height: 844 });
  const [title, save, group] = tree.children!;
  assert.deepEqual(title, { role: "text", label: "Settings", frame: { x: 16, y: 60, width: 184, height: 40 } });
  assert.deepEqual(save, { role: "button", label: "Save", id: "save", frame: { x: 300, y: 60, width: 74, height: 44 } });
  assert.equal(group?.role, "other");
  assert.deepEqual(group?.children?.[0], { role: "text", label: "Email", value: "a@b.co", frame: { x: 16, y: 140, width: 358, height: 44 } });
});

test("garbage input is a clear error", () => {
  assert.throws(() => fromMaestroHierarchy("Error: no device"), /maestro hierarchy/);
});

test("malformed bounds become an empty frame, never NaN", () => {
  for (const bounds of ["[..,1][2,3]", "[1.2.3,0][4,4]"]) {
    assert.deepEqual(fromMaestroHierarchy(JSON.stringify({ attributes: { bounds } })).frame, { x: 0, y: 0, width: 0, height: 0 });
  }
});

test("log lines with braces before the JSON and text after it are ignored", () => {
  const json = JSON.stringify({ attributes: { bounds: "[0,0][10,20]", text: "Hi" } });
  const t = fromMaestroHierarchy(`Running {device}\n${json}\nUpdate available {v2}\n`);
  assert.equal(t.label, "Hi");
  assert.equal(t.frame.height, 20);
});

test("a JSON log line before the tree is not mistaken for the tree; truncated output is an error", () => {
  const json = JSON.stringify({ attributes: { text: "Hi" }, children: [] }, null, 2);
  assert.equal(fromMaestroHierarchy(`{"level":"info"}\nConfig: {}\n${json}\n`).label, "Hi");
  assert.throws(() => fromMaestroHierarchy(json.slice(0, -2)), /maestro hierarchy/);
});

test("an object with a wrongly shaped attributes or children field is not the tree", () => {
  const tree = '{\n  "attributes": { "text": "Hi", "bounds": "[0,0][10,10]" },\n  "children": []\n}';
  for (const log of ['{"attributes": null}', '{"children": 3}', '{"children": ["x"]}', '{"children": [null]}']) {
    assert.equal(fromMaestroHierarchy(`${log}\n${tree}`).label, "Hi", log);
    assert.throws(() => fromMaestroHierarchy(log), /Could not read/, log);
  }
});

test("non-string attribute values are dropped, never stored on the tree", () => {
  const n = fromMaestroHierarchy('{"attributes": {"text": 123, "resource-id": {}, "value": true, "bounds": ["[0,0][10,10]"]}, "children": []}');
  assert.deepEqual(n, { role: "other", frame: { x: 0, y: 0, width: 0, height: 0 } });
});
