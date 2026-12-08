import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { auditA11y, type A11yNode } from "../src/a11y.ts";
import { fromMaestroHierarchy } from "../src/maestro-hierarchy.ts";
import { formatReview, reviewScreen } from "../src/review.ts";
import { png } from "./helpers.ts";

const node = (role: string, label: string | undefined, x: number, y: number, width: number, height: number, children?: A11yNode[]): A11yNode => ({
  role,
  ...(label !== undefined && { label }),
  frame: { x, y, width, height },
  ...(children && { children }),
});
const screenOf = (...children: A11yNode[]) => ({ png: png(39, 84, [255, 255, 255]), tree: node("other", undefined, 0, 0, 39, 84, children) });

test("a11y: audit rules become findings with rect, severity and a note naming the element", () => {
  const findings = reviewScreen("home", screenOf(node("button", undefined, 4, 8, 20, 20), node("button", "Save", 4, 40, 30, 30)));
  assert.deepEqual(findings, [
    { check: "a11y", screen: "home", rect: [4, 8, 20, 20], severity: "error", note: "button has no label" },
    { check: "a11y", screen: "home", rect: [4, 8, 20, 20], severity: "warn", note: "button target 20×20 pt, under 44" },
    { check: "a11y", screen: "home", rect: [4, 40, 30, 30], severity: "warn", note: 'button "Save" target 30×30 pt, under 44' },
  ]);
});

test("copy: the same text stacked twice is flagged once; nested, distant and side-by-side repeats are not", () => {
  const findings = reviewScreen(
    "home",
    screenOf(
      node("text", "Today", 16, 10, 80, 20), // doubled header: 4 pt gap
      node("text", "Today", 16, 34, 80, 20),
      node("other", "Row", 0, 60, 39, 20, [node("text", "Row", 2, 62, 20, 16)]), // container + its own text
      node("text", "chevron", 30, 100, 7, 12), // icons repeated row after row
      node("text", "chevron", 30, 140, 7, 12),
      node("text", "Yes", 0, 200, 15, 20), // side by side on one line
      node("text", "Yes", 20, 200, 15, 20),
    ),
  );
  assert.deepEqual(findings, [{ check: "copy", screen: "home", rect: [16, 10, 80, 44], severity: "warn", note: 'text "Today" appears twice, stacked' }]);
});

test("layout: a sibling 2–8 pt off its siblings' shared left edge is flagged; other columns and other parents are not", () => {
  const card = node("other", "Card", 0, 0, 39, 84, [
    node("text", "Title", 16, 10, 100, 20),
    node("text", "Subtitle", 16, 32, 100, 16),
    node("text", "Calendar", 19, 50, 100, 16), // 3 pt off
    node("text", "chevron", 347, 30, 7, 12), // a different column, far right
    node("text", "Tiny nudge", 17, 70, 100, 16), // 1 pt: rounding, not a bug
  ]);
  const other = node("other", "Other", 0, 100, 39, 40, [node("text", "Elsewhere", 22, 104, 100, 16)]);
  const findings = reviewScreen("home", screenOf(card, other)).filter((f) => f.check === "layout");
  assert.deepEqual(findings, [{ check: "layout", screen: "home", rect: [19, 50, 100, 16], severity: "warn", note: 'text "Calendar" left edge 3 pt off its siblings at x 16' }]);
});

test("case 4: on the real fixture trees with unchanged pixels, only audit findings remain", async () => {
  for (const f of ["maestro-hierarchy-cli-motion", "maestro-inspect-settings-accessibility", "maestro-inspect-settings-home"]) {
    const tree = fromMaestroHierarchy(await readFile(new URL(`./fixtures/${f}.json`, import.meta.url), "utf8"));
    const capture = { png: png(39, 84, [255, 255, 255]), tree };
    const findings = reviewScreen(f, capture, { baseline: capture });
    assert.deepEqual(findings.filter((x) => x.check !== "a11y"), [], f);
    assert.equal(findings.length, auditA11y(tree).length, f);
  }
});

test("pixel: each changed region vs baseline becomes a rect in points, masked ids are ignored, the element under it is named", () => {
  const white: [number, number, number] = [255, 255, 255];
  const red: [number, number, number] = [255, 0, 0];
  // @2x: 78×168 px is 39×84 pt.
  const tree = node("other", undefined, 0, 0, 39, 84, [
    { ...node("text", "12:00", 0, 0, 39, 8), id: "clock" },
    node("text", "Badge", 8, 18, 10, 10),
  ]);
  const baseline = { png: png(78, 168, white), tree };
  const current = { png: png(78, 168, white, [{ x: 20, y: 40, w: 10, h: 10, rgb: red }, { x: 4, y: 2, w: 20, h: 8, rgb: red }]), tree };
  const findings = reviewScreen("home", current, { baseline, masks: ["clock"] });
  assert.deepEqual(findings, [{ check: "pixel", screen: "home", rect: [10, 20, 5, 5], severity: "info", note: 'changed vs baseline at text "Badge"' }]);
  assert.deepEqual(reviewScreen("home", current, { baseline: current }), [], "identical capture: no findings");
});

test("format: a clean run is one line; each finding is one line with screen, severity, check, rect in pt and note", () => {
  assert.equal(formatReview([]), "4 checks, 0 findings");
  assert.equal(
    formatReview(
      [
        { check: "a11y", screen: "home", rect: [4, 8, 20, 20], severity: "error", note: "button has no label" },
        { check: "pixel", screen: "profile", rect: [10, 20, 5, 5], severity: "info", note: 'changed vs baseline at text "Badge"' },
      ],
      { "pixel skipped, no baseline": ["settings"], "all checks skipped, unreadable a11y tree": ["about"] },
    ),
    [
      "4 checks, 2 findings",
      "home     error  a11y   4,8 20×20 pt  button has no label",
      'profile  info   pixel  10,20 5×5 pt  changed vs baseline at text "Badge"',
      "pixel skipped, no baseline: settings",
      "all checks skipped, unreadable a11y tree: about",
    ].join("\n"),
  );
});

test("cases 1, 3, 5, 6: a 1170×2532 real screen reviews in under 1 s, twice byte-identical, every note ≤ 80 chars and naming an element", async () => {
  const tree = fromMaestroHierarchy(await readFile(new URL("./fixtures/maestro-inspect-settings-accessibility.json", import.meta.url), "utf8"));
  const white: [number, number, number] = [255, 255, 255];
  const baseline = { png: png(1170, 2532, white), tree };
  const current = { png: png(1170, 2532, white, [{ x: 90, y: 1380, w: 600, h: 60, rgb: [0, 0, 0] }]), tree };
  const t0 = performance.now();
  const first = formatReview(reviewScreen("a11y", current, { baseline }));
  assert.ok(performance.now() - t0 < 1000, "under 1 s");
  assert.equal(formatReview(reviewScreen("a11y", current, { baseline })), first);
  const lines = first.split("\n").slice(1);
  assert.ok(lines.some((l) => l.includes(" pixel ")), "the pixel change is found");
  for (const l of lines) {
    const note = l.split(" pt  ")[1] ?? "";
    assert.ok(note.length <= 80, `≤ 80: ${note}`);
    assert.match(note, /"[^"]+"|\[id [^\]]+\]/, `names an element: ${note}`);
  }
});

const W: [number, number, number] = [255, 255, 255];
const RED: [number, number, number] = [255, 0, 0];
const noteOf = (line: string) => line.split(" pt  ").slice(1).join(" pt  ");

test("masks: a masked control keeps its a11y findings, and its pixels never count, moved or only in the current capture", () => {
  const clock = (y: number) => ({ ...node("button", undefined, 0, y, 10, 10), id: "clock" });
  const current = { png: png(78, 168, W, [{ x: 0, y: 80, w: 20, h: 20, rgb: RED }]), tree: node("other", undefined, 0, 0, 39, 84, [clock(40)]) };
  const moved = { png: png(78, 168, W, [{ x: 0, y: 0, w: 20, h: 20, rgb: RED }]), tree: node("other", undefined, 0, 0, 39, 84, [clock(0)]) };
  const absent = { png: png(78, 168, W), tree: node("other", undefined, 0, 0, 39, 84, []) };
  for (const baseline of [moved, absent]) {
    const findings = reviewScreen("home", current, { baseline, masks: ["clock"] });
    assert.deepEqual(findings.filter((f) => f.check === "pixel"), []);
    assert.equal(findings.filter((f) => f.check === "a11y").length, auditA11y(current.tree).length);
  }
});

test("copy: the same button in separate rows is not doubled copy", () => {
  const row = (y: number) => node("other", undefined, 0, y, 390, 44, [node("button", "Edit", 300, y + 4, 60, 36)]);
  assert.deepEqual(reviewScreen("home", screenOf(row(0), row(44))).filter((f) => f.check === "copy"), []);
});

test("layout: a second aligned group is a column, not a nudge", () => {
  const card = node("other", "Card", 0, 0, 390, 200, [16, 16, 16, 20, 20].map((x, i) => node("text", `Row ${i}`, x, i * 20, 100, 16)));
  assert.deepEqual(reviewScreen("home", screenOf(card)).filter((f) => f.check === "layout"), []);
});

test("notes stay on one line and ≤ 80 chars whatever the label or id holds", () => {
  const long = 'A "quoted"\nlabel that goes on and on and on and on and on and on';
  const card = node("other", undefined, 0, 200, 390, 100, [
    node("text", "One", 16, 200, 100, 16),
    node("text", "Two", 16, 220, 100, 16),
    node("text", "Three", 16, 240, 100, 16),
    node("text", long, 22, 260, 100, 16),
  ]);
  const findings = reviewScreen(
    "home",
    screenOf(
      node("button", long, 4, 8, 20, 20),
      { ...node("button", undefined, 4, 40, 20, 20), id: "close\nbutton" },
      node("text", long, 16, 100, 80, 20),
      node("text", long, 16, 124, 80, 20),
      card,
    ),
  );
  assert.deepEqual([...new Set(findings.map((f) => f.check))].sort(), ["a11y", "copy", "layout"]);
  const lines = formatReview(findings).split("\n");
  assert.equal(lines.length, 1 + findings.length);
  for (const l of lines.slice(1)) assert.ok(noteOf(l).length <= 80, `≤ 80: ${noteOf(l)}`);
});

test("pixel: 1 px at @3x is at least 1×1 pt; a change over nothing named says so; a removed element is named as it was", () => {
  const badge = node("other", undefined, 0, 0, 39, 84, [node("text", "Badge", 8, 18, 10, 10)]);
  const bare = node("other", undefined, 0, 0, 39, 84, []);
  const base = { png: png(117, 252, W), tree: badge };
  assert.deepEqual(reviewScreen("home", { png: png(117, 252, W, [{ x: 60, y: 200, w: 1, h: 1, rgb: RED }]), tree: badge }, { baseline: base }), [
    { check: "pixel", screen: "home", rect: [20, 66, 1, 1], severity: "info", note: "changed vs baseline" },
  ]);
  assert.deepEqual(reviewScreen("home", { png: png(117, 252, W, [{ x: 24, y: 54, w: 30, h: 30, rgb: RED }]), tree: bare }, { baseline: base }), [
    { check: "pixel", screen: "home", rect: [8, 18, 10, 10], severity: "info", note: 'changed vs baseline where text "Badge" was' },
  ]);
});

test("pixel: an empty root frame takes its scale from the widest element, also for a size mismatch", () => {
  const tree = node("other", undefined, 0, 0, 0, 0, [node("other", undefined, 0, 0, 39, 84), node("text", "Badge", 8, 18, 10, 10)]);
  const baseline = { png: png(78, 168, W), tree };
  assert.deepEqual(reviewScreen("home", { png: png(78, 168, W, [{ x: 20, y: 40, w: 10, h: 10, rgb: RED }]), tree }, { baseline }), [
    { check: "pixel", screen: "home", rect: [10, 20, 5, 5], severity: "info", note: 'changed vs baseline at text "Badge"' },
  ]);
  assert.deepEqual(reviewScreen("home", { png: png(78, 170, W), tree }, { baseline }), [
    { check: "pixel", screen: "home", rect: [0, 0, 39, 85], severity: "warn", note: "screen size changed vs baseline" },
  ]);
});

test("pixel: scattered changes give the 8 largest regions and one line counting the rest", () => {
  const tree = node("other", undefined, 0, 0, 39, 84, [node("text", "Grid", 0, 0, 39, 84)]);
  const patches = Array.from({ length: 32 }, (_, i) => ({ x: (i % 4) * 20, y: Math.floor(i / 4) * 20, w: 2, h: 2, rgb: RED }));
  const pixel = reviewScreen("home", { png: png(78, 168, W, patches), tree }, { baseline: { png: png(78, 168, W), tree } }).filter((f) => f.check === "pixel");
  assert.equal(pixel.length, 9);
  assert.deepEqual(pixel.filter((f) => f.note.startsWith("24 more")), [
    { check: "pixel", screen: "home", rect: [0, 0, 39, 84], severity: "info", note: '24 more changed regions, run diff then get screen kind "diff"' },
  ]);
});

test("an element inside a region's empty space is not blamed for its changed pixels", () => {
  const tree = node("other", undefined, 0, 0, 90, 90, [node("text", "Unchanged center", 40, 40, 20, 20)]);
  const baseline = { png: png(90, 90, W), tree };
  const current = { png: png(90, 90, W, [
    { x: 5, y: 5, w: 81, h: 1, rgb: RED },
    { x: 5, y: 5, w: 1, h: 81, rgb: RED },
  ]), tree };
  assert.deepEqual(reviewScreen("home", current, { baseline }), [
    { check: "pixel", screen: "home", rect: [5, 5, 81, 81], severity: "info", note: "changed vs baseline" },
  ]);
});
