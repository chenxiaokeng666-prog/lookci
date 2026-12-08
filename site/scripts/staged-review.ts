// Runs lookci's real review and diff code (src/) on the two staged screens used on the home page and writes
// site/src/lib/staged-review.json. Nothing in that file is typed by hand.
//
//   node site/scripts/staged-review.ts        (from the repo root, with node_modules installed)
//
// site/scripts/staged/{before,after}.png are 2x screenshots (786 px wide) of the HTML mock in DiffWorkbench.astro
// with the annotation layers hidden; the a11y trees come from site/src/lib/staged-screen.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { diffA11y } from "../../src/a11y.ts";
import { compare } from "../../src/annotate.ts";
import { diffPixels } from "../../src/pixel.ts";
import { formatDiff } from "../../src/report.ts";
import { formatReview, reviewScreen } from "../../src/review.ts";
import { after, before, SCREEN, treeOf } from "../src/lib/staged-screen.ts";

const png = (name: string) => readFileSync(new URL(`./staged/${name}.png`, import.meta.url));
const cap = { before: { png: png("before"), tree: treeOf(before) }, after: { png: png("after"), tree: treeOf(after) } };
const screen = "plans";

// The one non-deterministic concern (taste) is a cached swarm verdict, which formatReview prints as its own line.
const verdicts = { [screen]: { slop: "purple to pink gradient hero: brand choice, keep or change" } };

const found = reviewScreen(screen, cap.before);
const fixed = reviewScreen(screen, cap.after);

const px = diffPixels(cap.before.png, cap.after.png, { regions: true });
const scale = 786 / SCREEN.w;
const results = [{
  screen, status: "changed" as const, pixelRatio: px.ratio, stable: true,
  changes: diffA11y(cap.before.tree, cap.after.tree),
}];

// The images the `screen` tool returns: kind "compare" (annotated before | arrow | after, green checks on what is fixed) and kind "diff".
const marks = found.map(({ rect, severity }) => ({ rect, severity }));
const stillThere = new Set(fixed.map((f) => `${f.check}${f.rect}${f.note}`));
const pub = (name: string) => new URL(`../public/screens/${name}.png`, import.meta.url);
writeFileSync(pub("staged-compare"), compare(cap.before.png, cap.after.png, {
  beforeFindings: marks,
  fixedRects: found.filter((f) => !stillThere.has(`${f.check}${f.rect}${f.note}`)).map((f) => f.rect),
  pixelScale: scale,
}));
writeFileSync(pub("staged-diff"), px.diffPng!);

const round = (n: number) => Math.round(n * 10) / 10;
writeFileSync(new URL("../src/lib/staged-review.json", import.meta.url), JSON.stringify({
  screen: SCREEN,
  review: { findings: found.map(({ check, severity, rect, note }) => ({ check, severity, rect, note })), text: formatReview(found, {}, false, { verdicts }) },
  reviewAfter: { findings: fixed.length, text: formatReview(fixed) },
  diff: {
    text: formatDiff(results),
    regions: (px.regions ?? []).map((r) => [r.x, r.y, r.width, r.height].map((n) => round(n / scale))),
  },
}, null, 2) + "\n");
