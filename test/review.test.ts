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

test("case 4: on the real fixtures copy and layout add nothing, and a11y matches the audit exactly", async () => {
  for (const f of ["maestro-hierarchy-cli-motion", "maestro-inspect-settings-accessibility", "maestro-inspect-settings-home"]) {
    const tree = fromMaestroHierarchy(await readFile(new URL(`./fixtures/${f}.json`, import.meta.url), "utf8"));
    const findings = reviewScreen(f, { png: png(39, 84, [255, 255, 255]), tree });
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
      ["settings"],
    ),
    [
      "4 checks, 2 findings",
      "home     error  a11y   4,8 20×20 pt  button has no label",
      'profile  info   pixel  10,20 5×5 pt  changed vs baseline at text "Badge"',
      "pixel skipped, no baseline: settings",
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
