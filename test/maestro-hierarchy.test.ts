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
