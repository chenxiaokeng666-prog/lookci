// Four deterministic checks over one stored capture (docs/06-ux-cases.md). lookci finds; the coding agent fixes (D3, D11).
import { auditA11y, flatten, type A11yElement, type A11yNode, type Frame } from "./a11y.ts";
import { diffPixels } from "./pixel.ts";
import { maskRects, pngWidth, stripMasked, type Store } from "./store.ts";

export type Check = "a11y" | "copy" | "layout" | "pixel";
export type Severity = "error" | "warn" | "info";
export type Finding = { check: Check; screen: string; rect: [number, number, number, number]; severity: Severity; note: string };
export type Capture = { png: Buffer; tree: A11yNode };

const SEVERITY_RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };
const LABEL_MAX = 40; // keeps every note under 80 chars

const rectOf = (f: Frame): Finding["rect"] => [Math.round(f.x), Math.round(f.y), Math.round(f.width), Math.round(f.height)];
const clip = (s: string) => (s.length > LABEL_MAX ? `${s.slice(0, LABEL_MAX - 1)}…` : s);
/** `button "Save"`, or `button [id close]`: something the agent can grep for. */
const name = (el: A11yElement) =>
  `${el.role}${el.label ? ` ${JSON.stringify(clip(el.label))}` : el.id ? ` [id ${clip(el.id)}]` : ""}`;

function a11yFindings(screen: string, tree: A11yNode): Finding[] {
  return auditA11y(tree).map(({ rule, element: el }) => {
    const base = { check: "a11y" as const, screen, rect: rectOf(el.frame) };
    if (rule === "missing-label") return { ...base, severity: "error" as const, note: `${name(el)} has no label` };
    if (rule === "small-target") {
      return { ...base, severity: "warn" as const, note: `${name(el)} target ${Math.round(el.frame.width)}×${Math.round(el.frame.height)} pt, under 44` };
    }
    return { ...base, severity: "warn" as const, note: `${name(el)} looks truncated` };
  });
}

const intersects = (a: Frame, b: Frame) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const union = (a: Frame, b: Frame): Frame => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

/** The same text stacked with a gap under half its height: a doubled header. */
function copyFindings(screen: string, tree: A11yNode): Finding[] {
  const els = flatten(tree).filter((el) => el.label?.trim());
  const out: Finding[] = [];
  els.forEach((a, i) => {
    for (const b of els.slice(i + 1)) {
      if (a.label!.trim() !== b.label!.trim() || intersects(a.frame, b.frame)) continue;
      const overlapX = Math.min(a.frame.x + a.frame.width, b.frame.x + b.frame.width) - Math.max(a.frame.x, b.frame.x);
      const [top, bottom] = a.frame.y <= b.frame.y ? [a.frame, b.frame] : [b.frame, a.frame];
      const gap = bottom.y - (top.y + top.height);
      if (overlapX <= 0 || gap > Math.min(a.frame.height, b.frame.height) / 2) continue;
      out.push({ check: "copy", screen, rect: rectOf(union(a.frame, b.frame)), severity: "warn", note: `${name(a)} appears twice, stacked` });
    }
  });
  return out;
}

const NUDGE_MIN_PT = 2; // 1 pt is rounding
const NUDGE_MAX_PT = 8; // further off is a different column

/** A child whose left edge sits 2–8 pt off the one edge most of its siblings share. */
function layoutFindings(screen: string, node: A11yNode, out: Finding[] = []): Finding[] {
  const kids = node.children ?? [];
  const counts = new Map<number, number>();
  for (const k of kids) counts.set(Math.round(k.frame.x), (counts.get(Math.round(k.frame.x)) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const [edge, n] = ranked[0] ?? [0, 0];
  if (n >= 2 && n > (ranked[1]?.[1] ?? 0)) {
    for (const k of kids) {
      const off = Math.abs(Math.round(k.frame.x) - edge);
      if (off < NUDGE_MIN_PT || off > NUDGE_MAX_PT || !(k.label || k.id)) continue;
      out.push({ check: "layout", screen, rect: rectOf(k.frame), severity: "warn", note: `${name(k)} left edge ${off} pt off its siblings at x ${edge}` });
    }
  }
  for (const k of kids) layoutFindings(screen, k, out);
  return out;
}

const area = (f: Frame) => f.width * f.height;
const contains = (f: Frame, x: number, y: number) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;

/** The smallest named element under the region's centre, else the nearest named one. */
function elementAt(tree: A11yNode, r: Frame): A11yElement | undefined {
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  const dist = (f: Frame) => Math.hypot(f.x + f.width / 2 - x, f.y + f.height / 2 - y);
  const named = flatten(tree).filter((el) => el.label || el.id);
  const under = named.filter((el) => contains(el.frame, x, y)).sort((a, b) => area(a.frame) - area(b.frame));
  return under[0] ?? named.sort((a, b) => dist(a.frame) - dist(b.frame))[0];
}

function pixelFindings(screen: string, current: Capture, baseline: Capture, maskIds: Set<string>): Finding[] {
  const masks = [...maskRects(baseline.tree, maskIds, pngWidth(baseline.png)), ...maskRects(current.tree, maskIds, pngWidth(current.png))];
  const diff = diffPixels(baseline.png, current.png, { masks });
  const { frame } = current.tree;
  if (diff.sizeMismatch) return [{ check: "pixel", screen, rect: rectOf(frame), severity: "warn", note: "screen size changed vs baseline" }];
  const scale = pngWidth(current.png) / (frame.width || pngWidth(current.png));
  return diff.regions.map((px) => {
    const r = { x: px.x / scale, y: px.y / scale, width: px.width / scale, height: px.height / scale };
    const el = elementAt(current.tree, r);
    return { check: "pixel" as const, screen, rect: rectOf(r), severity: "info" as const, note: `changed vs baseline${el ? ` at ${name(el)}` : ""}` };
  });
}

export function reviewScreen(screen: string, current: Capture, opts: { baseline?: Capture; masks?: string[] } = {}): Finding[] {
  const maskIds = new Set(opts.masks ?? []);
  const tree = stripMasked(current.tree, maskIds);
  return [
    ...a11yFindings(screen, tree),
    ...copyFindings(screen, tree),
    ...layoutFindings(screen, tree),
    ...(opts.baseline ? pixelFindings(screen, { ...current, tree }, opts.baseline, maskIds) : []),
  ].sort(byPlace);
}

/** Every captured screen of a run; pixel only where a baseline exists. */
export async function reviewRun(store: Store, opts: { runId?: string; masks?: string[] } = {}) {
  const run = await store.finishedRun(opts.runId);
  const baseline = await store.baselineKeys(run.fingerprintId);
  const findings: Finding[] = [];
  const noBaseline: string[] = [];
  for (const screen of Object.keys(run.screens).sort()) {
    const png = await store.readScreen(run.runId, screen, "current");
    const tree = JSON.parse((await store.readScreen(run.runId, screen, "a11y")).toString("utf8")) as A11yNode;
    const base = baseline.includes(screen) ? await store.readBaseline(run.fingerprintId, screen) : undefined;
    if (!base) noBaseline.push(screen);
    findings.push(...reviewScreen(screen, { png, tree }, { baseline: base, masks: opts.masks }));
  }
  return { run, findings, noBaseline };
}

function byPlace(a: Finding, b: Finding): number {
  return (
    a.rect[1] - b.rect[1] ||
    a.rect[0] - b.rect[0] ||
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    a.check.localeCompare(b.check) ||
    a.note.localeCompare(b.note)
  );
}

/** Agent-facing text: one header line, then one line per finding. */
export function formatReview(findings: Finding[], noBaseline: string[] = []): string {
  const w = Math.max(0, ...findings.map((f) => f.screen.length));
  const lines = [`4 checks, ${findings.length} finding${findings.length === 1 ? "" : "s"}`];
  for (const f of findings) {
    const [x, y, width, height] = f.rect;
    lines.push(`${f.screen.padEnd(w)}  ${f.severity.padEnd(5)}  ${f.check.padEnd(5)}  ${x},${y} ${width}×${height} pt  ${f.note}`);
  }
  if (noBaseline.length) lines.push(`pixel skipped, no baseline: ${noBaseline.join(", ")}`);
  return lines.join("\n");
}
