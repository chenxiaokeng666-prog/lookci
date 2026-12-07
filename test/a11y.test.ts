import { test } from "node:test";
import assert from "node:assert/strict";
import { auditA11y, diffA11y, type A11yNode } from "../src/a11y.ts";

const f = (x: number, y: number, width = 100, height = 44) => ({ x, y, width, height });
const screen = (children: A11yNode[]): A11yNode => ({ role: "other", frame: f(0, 0, 390, 844), children });

test("identical trees have no changes", () => {
  const t = screen([{ role: "button", label: "Save", id: "save", frame: f(10, 10) }]);
  assert.deepEqual(diffA11y(t, t), []);
});

test("id match reports a label change, not add+remove", () => {
  const before = screen([{ role: "button", label: "Save", id: "save", frame: f(10, 10) }]);
  const after = screen([{ role: "button", label: "Submit", id: "save", frame: f(10, 10) }]);
  const [c, ...rest] = diffA11y(before, after);
  assert.equal(rest.length, 0);
  assert.equal(c?.kind, "changed");
  assert.deepEqual(c?.kind === "changed" && c.fields, ["label"]);
});

test("role+label match in document order, then frame move > 2pt is a change", () => {
  const before = screen([
    { role: "text", label: "Hello", frame: f(0, 100) },
    { role: "text", label: "Hello", frame: f(0, 200) },
  ]);
  const after = screen([
    { role: "text", label: "Hello", frame: f(0, 101) }, // 1pt: noise
    { role: "text", label: "Hello", frame: f(0, 244) },
  ]);
  const changes = diffA11y(before, after);
  assert.equal(changes.length, 1);
  const c = changes[0]!;
  assert.ok(c.kind === "changed");
  assert.deepEqual(c.fields, ["frame"]);
  assert.equal(c.before.frame.y, 200);
});

test("role + nearby frame matches an unlabeled-to-labeled element; far ones are add/remove", () => {
  const before = screen([
    { role: "image", label: "Avatar", frame: f(10, 10) },
    { role: "switch", value: "0", frame: f(300, 500) },
  ]);
  const after = screen([
    { role: "image", label: "Profile photo", frame: f(12, 14) },
    { role: "switch", value: "0", frame: f(300, 700) },
  ]);
  const kinds = diffA11y(before, after).map((c) => c.kind).sort();
  assert.deepEqual(kinds, ["added", "changed", "removed"]);
});

test("non-meaningful containers are ignored", () => {
  const before = screen([{ role: "other", frame: f(0, 0), children: [{ role: "text", label: "Hi", frame: f(0, 0) }] }]);
  const after = screen([{ role: "text", label: "Hi", frame: f(0, 0) }]);
  assert.deepEqual(diffA11y(before, after), []);
});

test("audit flags missing label, small target and truncation", () => {
  const t = screen([
    { role: "button", frame: f(0, 0, 44, 44) },
    { role: "button", label: "Tiny", frame: f(0, 0, 30, 30) },
    { role: "text", label: "Read more about…", frame: f(0, 0) },
    { role: "textfield", value: "typed", frame: f(0, 0, 200, 44) },
    { role: "button", label: "OK", frame: f(0, 0, 44, 44) },
  ]);
  assert.deepEqual(
    auditA11y(t).map((x) => `${x.rule}:${x.element.label ?? ""}`),
    ["missing-label:", "small-target:Tiny", "truncated:Read more about…"],
  );
});

test("elements with different ids never pair up, by label or by position", () => {
  const save = { role: "button", label: "Go", id: "save", frame: f(0, 100) };
  const del = { role: "button", label: "Go", id: "delete", frame: f(0, 100) };
  const kinds = diffA11y(screen([save]), screen([del])).map((c) => c.kind).sort();
  assert.deepEqual(kinds, ["added", "removed"]);
  const unlabeled = (id: string) => ({ role: "button", id, frame: f(0, 100) });
  assert.deepEqual(diffA11y(screen([unlabeled("save")]), screen([unlabeled("delete")])).map((c) => c.kind).sort(), ["added", "removed"]);
});
