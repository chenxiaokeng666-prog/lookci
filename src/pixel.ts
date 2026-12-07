// Pixel diff with masks (docs/05-spec.md §2 rule 7). Masks are in image pixels.
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import type { Frame } from "./a11y.ts";

export type PixelDiff = {
  changedPixels: number;
  ratio: number;
  sizeMismatch: boolean;
  /** Red-on-grey diff image; absent when sizes differ. */
  diffPng?: Buffer;
  /** Bounding boxes (image pixels) of changed areas; empty when sizes differ. */
  regions: Frame[];
};

const CELL_PX = 8; // changes closer than one cell are one region

/** pixelmatch paints changed pixels pure red; everything else is grey (r = g = b). */
function regionsOf(diff: PNG): Frame[] {
  const cols = Math.ceil(diff.width / CELL_PX);
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  for (let y = 0; y < diff.height; y++) {
    for (let x = 0; x < diff.width; x++) {
      const i = (y * diff.width + x) * 4;
      if (diff.data[i] !== 255 || diff.data[i + 1] !== 0 || diff.data[i + 2] !== 0) continue;
      const c = Math.floor(y / CELL_PX) * cols + Math.floor(x / CELL_PX);
      const b = boxes.get(c);
      if (b) Object.assign(b, { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) });
      else boxes.set(c, { x0: x, y0: y, x1: x, y1: y });
    }
  }
  const regions: Frame[] = [];
  const seen = new Set<number>();
  for (const start of [...boxes.keys()].sort((a, b) => a - b)) {
    if (seen.has(start)) continue;
    seen.add(start);
    const box = { ...boxes.get(start)! };
    for (const queue = [start]; queue.length; ) {
      const c = queue.pop()!;
      const b = boxes.get(c)!;
      Object.assign(box, { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) });
      const [cx, cy] = [c % cols, Math.floor(c / cols)];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = (cy + dy) * cols + cx + dx;
          if (cx + dx < 0 || cx + dx >= cols || !boxes.has(n) || seen.has(n)) continue;
          seen.add(n);
          queue.push(n);
        }
      }
    }
    regions.push({ x: box.x0, y: box.y0, width: box.x1 - box.x0 + 1, height: box.y1 - box.y0 + 1 });
  }
  return regions;
}

export type PixelOptions = {
  masks?: Frame[];
  /** pixelmatch per-pixel colour threshold, 0..1. 0 = exact. */
  threshold?: number;
};

function paint(img: PNG, r: Frame): void {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(img.width, Math.ceil(r.x + r.width));
  const y1 = Math.min(img.height, Math.ceil(r.y + r.height));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 0;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
}

export function diffPixels(a: Buffer, b: Buffer, opts: PixelOptions = {}): PixelDiff {
  const ia = PNG.sync.read(a);
  const ib = PNG.sync.read(b);
  if (ia.width !== ib.width || ia.height !== ib.height) {
    return { changedPixels: Math.max(ia.width * ia.height, ib.width * ib.height), ratio: 1, sizeMismatch: true, regions: [] };
  }
  for (const m of opts.masks ?? []) {
    paint(ia, m);
    paint(ib, m);
  }
  const out = new PNG({ width: ia.width, height: ia.height });
  const changedPixels = pixelmatch(ia.data, ib.data, out.data, ia.width, ia.height, {
    threshold: opts.threshold ?? 0,
    includeAA: true,
  });
  return {
    changedPixels,
    ratio: changedPixels / (ia.width * ia.height),
    sizeMismatch: false,
    diffPng: PNG.sync.write(out),
    regions: changedPixels ? regionsOf(out) : [],
  };
}

/** Cheap equality used by the settle loop: same pixels after masks. */
export function samePixels(a: Buffer, b: Buffer, masks: Frame[] = []): boolean {
  return diffPixels(a, b, { masks }).changedPixels === 0;
}
