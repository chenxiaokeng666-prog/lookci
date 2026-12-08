// Draws numbered finding boxes on a screenshot (D20). Pure: Buffer in, Buffer out.
import { PNG } from "pngjs";

export type Severity = "error" | "warn" | "info" | "suggest";
export type Annotation = { rect: [number, number, number, number]; severity: Severity };
type Rgb = readonly [number, number, number];
type Rect = readonly [number, number, number, number]; // x, y, w, h

const COLOR: Record<Severity, Rgb> = { error: [0xe5, 0x48, 0x4d], warn: [0xf5, 0xa5, 0x24], info: [0x00, 0x90, 0xff], suggest: [0x00, 0x90, 0xff] };
const FIXED: Rgb = [0x30, 0xa4, 0x6c];
const WHITE: Rgb = [255, 255, 255];
const PAD: Rgb = [0xf2, 0xf2, 0xf2];
const ARROW: Rgb = [0x8b, 0x8d, 0x98];

// 5x7 digits, one string per row.
const DIGITS = [
  "01110 10001 10011 10101 11001 10001 01110", "00100 01100 00100 00100 00100 00100 01110",
  "01110 10001 00001 00010 00100 01000 11111", "11110 00001 00001 01110 00001 00001 11110",
  "00010 00110 01010 10010 11111 00010 00010", "11111 10000 11110 00001 00001 10001 01110",
  "00110 01000 10000 11110 10001 10001 01110", "11111 00001 00010 00100 01000 01000 01000",
  "01110 10001 10001 01110 10001 10001 01110", "01110 10001 10001 01111 00001 00010 01100",
].map((d) => d.split(" "));

// Scale is image px per pt (about 3 on a phone); a 3 pt stroke and a 1 pt font cell stay visible after chat downsizes the image.
const stroke = (scale: number) => Math.max(1, Math.round(3 * scale));
const cell = (scale: number) => Math.max(1, Math.round(scale));
export const compareGap = (scale: number) => Math.round(24 * scale);

function put(img: PNG, x: number, y: number, [r, g, b]: Rgb) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = 255;
}

/** Pixel (px, py) is inside the rounded rect; pixel centres, so corners stay symmetric. */
function inRound(px: number, py: number, [x, y, w, h]: Rect, r: number) {
  if (px < x || py < y || px >= x + w || py >= y + h) return false;
  r = Math.min(r, w / 2, h / 2);
  const dx = Math.max(x + r - px - 0.5, 0, px + 0.5 - (x + w - r));
  const dy = Math.max(y + r - py - 0.5, 0, py + 0.5 - (y + h - r));
  return dx * dx + dy * dy <= r * r;
}

function fillRound(img: PNG, box: Rect, r: number, rgb: Rgb, hole?: { box: Rect; r: number }) {
  const [x, y, w, h] = box;
  for (let py = Math.max(0, y); py < Math.min(img.height, y + h); py++) {
    for (let px = Math.max(0, x); px < Math.min(img.width, x + w); px++) {
      if (inRound(px, py, box, r) && !(hole && inRound(px, py, hole.box, hole.r))) put(img, px, py, rgb);
    }
  }
}

function line(img: PNG, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], t: number, rgb: Rgb) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let k = 0; k <= n; k++) {
    const cx = Math.round(x0 + ((x1 - x0) * k) / n) - Math.floor(t / 2);
    const cy = Math.round(y0 + ((y1 - y0) * k) / n) - Math.floor(t / 2);
    fillRound(img, [cx, cy, t, t], t / 2, rgb);
  }
}

/** Pill with its top-left on (x, y), nudged to stay inside the image; a number in white, or a check mark when `label` is empty. */
function badge(img: PNG, x: number, y: number, label: string, rgb: Rgb, scale: number) {
  const c = cell(scale);
  const h = 9 * c;
  const w = label ? label.length * 6 * c + 3 * c : h;
  const bx = Math.max(0, Math.min(x, img.width - w));
  const by = Math.max(0, y);
  fillRound(img, [bx, by, w, h], h / 2, rgb);
  if (!label) {
    line(img, [bx + 2.5 * c, by + 4.5 * c], [bx + 4 * c, by + 6 * c], c, WHITE);
    line(img, [bx + 4 * c, by + 6 * c], [bx + 6.5 * c, by + 2.5 * c], c, WHITE);
    return;
  }
  [...label].forEach((ch, n) => {
    DIGITS[Number(ch)]!.forEach((row, ry) => [...row].forEach((bit, rx) => {
      if (bit === "1") fillRound(img, [bx + 2 * c + n * 6 * c + rx * c, by + c + ry * c, c, c], 0, WHITE);
    }));
  });
}

/** The rect in image px, grown by one stroke so the outline sits around the element, not on it. */
function outerOf([x, y, w, h]: Rect, scale: number): Rect {
  const t = stroke(scale);
  return [Math.round(x * scale) - t, Math.round(y * scale) - t, Math.round(w * scale) + 2 * t, Math.round(h * scale) + 2 * t];
}

function draw(img: PNG, findings: Annotation[], scale: number) {
  const t = stroke(scale);
  const boxes = findings.map((f) => outerOf(f.rect, scale));
  findings.forEach((f, i) => {
    const [x, y, w, h] = boxes[i]!;
    fillRound(img, boxes[i]!, 2 * t, COLOR[f.severity], { box: [x + t, y + t, w - 2 * t, h - 2 * t], r: t });
  });
  // Badges in a second pass so a neighbour's outline never hides a number.
  findings.forEach((f, i) => badge(img, boxes[i]![0], boxes[i]![1] - 4 * cell(scale), String(i + 1), COLOR[f.severity], scale));
}

export function annotate(png: Buffer, findings: Annotation[], pixelScale: number): Buffer {
  const img = PNG.sync.read(png);
  draw(img, findings, pixelScale);
  return PNG.sync.write(img);
}

/** annotated before | arrow | after, with green checks on `fixedRects` (pt) in the after image. */
export function compare(
  before: Buffer, after: Buffer,
  opts: { beforeFindings: Annotation[]; fixedRects?: Annotation["rect"][]; pixelScale: number },
): Buffer {
  const scale = opts.pixelScale;
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  draw(a, opts.beforeFindings, scale);
  for (const r of opts.fixedRects ?? []) {
    const [x, y] = outerOf(r, scale);
    badge(b, x, y - 4 * cell(scale), "", FIXED, scale);
  }
  const gap = compareGap(scale);
  const out = new PNG({ width: a.width + gap + b.width, height: Math.max(a.height, b.height) });
  for (let i = 0; i < out.data.length; i += 4) out.data.set([...PAD, 255], i);
  PNG.bitblt(a, out, 0, 0, a.width, a.height, 0, 0);
  PNG.bitblt(b, out, 0, 0, b.width, b.height, a.width + gap, 0);
  const mid = Math.round(out.height / 2);
  const x0 = a.width + Math.round(gap * 0.2);
  const x1 = a.width + Math.round(gap * 0.8);
  const head = Math.round(gap * 0.2);
  const t = stroke(scale);
  line(out, [x0, mid], [x1, mid], t, ARROW);
  line(out, [x1, mid], [x1 - head, mid - head], t, ARROW);
  line(out, [x1, mid], [x1 - head, mid + head], t, ARROW);
  return PNG.sync.write(out);
}
