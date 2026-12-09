import { test } from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import type { ScreenResult } from "../src/report.ts";
import { acceptCommand, reviewPage, type ViewerScreen } from "../src/viewer.ts";

const run = { runId: "2026-12-09T10-00-00-000Z", fingerprintId: "abc123" };
const img = (src: string) => ({ src, width: 200, height: 400, scale: 2 });
const result = (screen: string, status: ScreenResult["status"], extra: Partial<ScreenResult> = {}): ScreenResult => ({
  screen, status, stable: true, changes: [], ...extra,
});
/** The page's embedded data, parsed the way the page script parses it. */
function data(html: string) {
  const m = /<script type="application\/json" id="lookci-data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, "embedded data block");
  return JSON.parse(m[1]!) as { runId: string; scope: string[]; screens: { key: string; status: string; pct: number | null; changes: { text: string; b: number[][]; a: number[][] }[]; cur: { mask: string | null; bands: number[][]; masks: number[][] } | null; base: unknown; intent?: string }[] };
}

test("screens are ordered changed → new → missing → unchanged, then by name", () => {
  const screens: ViewerScreen[] = [
    { result: result("a-same", "unchanged", { pixelRatio: 0 }), baseline: img("b/a.png"), current: img("a.png") },
    { result: result("z-gone", "missing"), baseline: img("b/z.png") },
    { result: result("m-new", "new"), current: img("m.png") },
    { result: result("y-diff", "changed", { pixelRatio: 0.0123 }), baseline: img("b/y.png"), current: img("y.png") },
    { result: result("b-diff", "changed", { pixelRatio: 0.5 }), baseline: img("b/b.png"), current: img("b.png") },
  ];
  const d = data(reviewPage(run, screens));
  assert.deepEqual(d.screens.map((s) => s.key), ["b-diff", "y-diff", "m-new", "z-gone", "a-same"]);
  assert.equal(d.screens[1]!.pct, 1.23);
  assert.equal(d.screens[2]!.pct, null);
  assert.equal(d.screens[2]!.base, null);
  assert.equal(d.runId, run.runId);
});

test("accept command: whole run without a selection, --screen list with one", () => {
  assert.equal(acceptCommand(run.runId, []), `lookci accept --run ${run.runId}`);
  assert.equal(acceptCommand(run.runId, ["home", "about"]), `lookci accept --run ${run.runId} --screen home,about`);
  assert.match(reviewPage(run, []), new RegExp(`<code id="accept">lookci accept --run ${run.runId}</code>`));
  // A page narrowed with --screens defaults to the screens it shows, so a copy never accepts unseen ones.
  const narrowed = reviewPage(run, [{ result: result("b", "new"), current: img("b.png") }, { result: result("a", "missing") }], true);
  assert.match(narrowed, new RegExp(`<code id="accept">lookci accept --run ${run.runId} --screen a,b</code>`));
  assert.deepEqual(data(narrowed).scope, ["a", "b"]);
});

test("change rects: frames in points become percentages of each image; masks and gutter bands too", () => {
  const before = { role: "button", label: "Save", frame: { x: 10, y: 20, width: 50, height: 10 } };
  const after = { ...before, label: "Pay", frame: { x: 10, y: 100, width: 50, height: 10 } };
  const shifted = [1, 2, 3].map((i) => ({ kind: "changed" as const, before: { role: "text", label: `r${i}`, frame: { x: 0, y: i * 10, width: 100, height: 10 } }, after: { role: "text", label: `r${i}`, frame: { x: 0, y: i * 10 + 6, width: 100, height: 10 } }, fields: ["frame" as const] }));
  const d = data(reviewPage(run, [{
    result: result("home", "changed", { pixelRatio: 0.1, changes: [{ kind: "changed", before, after, fields: ["label", "frame"] }, ...shifted] }),
    baseline: img("b/home.png"),
    current: { ...img("home.png"), mask: "masks/home.png", rows: [[40, 60]], masks: [{ x: 0, y: 0, width: 100, height: 40 }] },
  }]));
  const s = d.screens[0]!;
  assert.equal(s.changes[0]!.text, '~ button "Save" → "Pay", moved (0, +80)');
  assert.deepEqual(s.changes[0]!.b, [[10, 10, 50, 5]]); // x 10pt×2/200px, y 20pt×2/400px …
  assert.deepEqual(s.changes[0]!.a, [[10, 50, 50, 5]]);
  assert.equal(s.changes[1]!.text, "↕ 3 elements shifted (0, +6)");
  assert.equal(s.changes[1]!.a.length, 3);
  assert.equal(s.cur!.mask, "masks/home.png");
  assert.deepEqual(s.cur!.bands, [[10, 5]]);
  assert.deepEqual(s.cur!.masks, [[0, 0, 50, 10]]);
});

test("the ? sheet lists every key the page script handles in that mode", () => {
  const handled = [...reviewPage(run, []).matchAll(/k === "([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(handled.includes("?") && handled.includes("j") && handled.includes("a"), "handler keys found");
  const shown = (k: string) => ({ ArrowDown: "↓", ArrowUp: "↑", ArrowLeft: "←", ArrowRight: "→", "=": "+" })[k] ?? k;
  // Offline the page builds an accept command (x, c); served it records decisions (a, d).
  for (const [html, only, not] of [[reviewPage(run, []), ["x", "c"], ["a", "d"]], [reviewPage(run, [], false, { token: "t" }), ["a", "d"], ["x", "c"]]] as const) {
    const sheet = /<dialog id="keys"[\s\S]*?<\/dialog>/.exec(html)?.[0];
    assert.ok(sheet, "shortcut dialog");
    for (const k of handled) if (!(not as readonly string[]).includes(k)) assert.ok(sheet.includes(`<kbd>${shown(k)}</kbd>`), `sheet lists ${k}`);
    for (const k of only) assert.ok(sheet.includes(`<kbd>${k}</kbd>`));
    for (const k of not) assert.ok(!sheet.includes(`<kbd>${k}</kbd>`), `sheet hides ${k}`);
  }
});

test("served mode: Accept and Decline replace the terminal block; the token rides in the data", () => {
  const screens: ViewerScreen[] = [{ result: result("home", "changed", { pixelRatio: 0.1 }), baseline: img("b/home.png"), current: img("home.png") }];
  const offline = reviewPage(run, screens);
  const served = reviewPage(run, screens, false, { token: "abc" });
  assert.match(offline, /<code id="accept">/);
  assert.doesNotMatch(offline, /id="yes"|id="send"/);
  assert.equal((data(offline) as { token?: string }).token, undefined);
  assert.doesNotMatch(served, /<code id="accept">/);
  assert.match(served, /<button[^>]*id="yes"[^>]*>Accept<\/button>/);
  assert.match(served, /<button[^>]*id="no"[^>]*>Decline<\/button>/);
  assert.match(served, /<button[^>]*id="send"[^>]*>Send to agent<\/button>/);
  assert.match(served, /<textarea[^>]*id="note"[^>]*maxlength="2000"/);
  assert.equal((data(served) as { token?: string }).token, "abc");
});

test("theme: a toggle in the header; dark tokens apply under the system setting unless light is picked, and when dark is picked", () => {
  const html = reviewPage(run, []);
  assert.match(html, /<button[^>]*id="theme"/);
  const dark = /:root\[data-theme=dark\]\{([^}]*)\}/.exec(html)?.[1];
  assert.ok(dark && dark.includes("--bg:#0b0b0c"));
  assert.ok(html.includes(`@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${dark}}}`));
  assert.match(html, /localStorage\.getItem\("lookci-theme"\)/);
});

test("swipe: the divider carries a grip people can drag, by mouse or touch", () => {
  const html = reviewPage(run, []);
  assert.match(html, /\.divider\{[^}]*touch-action:none/);
  assert.match(html, /class: "grip"/);
});

test("labels from the app under test cannot break out of the embedded JSON or the markup", () => {
  const evil = '</script><script>alert(1)</script><!--';
  const html = reviewPage({ runId: run.runId, fingerprintId: "<b>" }, [{
    result: result("home", "changed", { pixelRatio: 0.1, changes: [{ kind: "added", after: { role: "button", label: evil, frame: { x: 0, y: 0, width: 1, height: 1 } } }] }),
    baseline: img("b/home.png"),
    current: img("home.png"),
    intent: evil,
  }]);
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<b>/);
  assert.equal((html.match(/<\/script>/g) ?? []).length, 3); // the theme setter, the data block and the page script
  const d = data(html);
  assert.equal(d.screens[0]!.changes[0]!.text, `+ button ${JSON.stringify(evil)}`);
  assert.equal(d.screens[0]!.intent, evil);
});

test("every inline page script parses", () => {
  const scripts = [...reviewPage(run, []).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
  assert.ok(scripts.length, "page has an inline script");
  for (const body of scripts) new Script(body); // throws on a SyntaxError
});
