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
};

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
    return { changedPixels: Math.max(ia.width * ia.height, ib.width * ib.height), ratio: 1, sizeMismatch: true };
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
  };
}

/** Cheap equality used by the settle loop: same pixels after masks. */
export function samePixels(a: Buffer, b: Buffer, masks: Frame[] = []): boolean {
  return diffPixels(a, b, { masks }).changedPixels === 0;
}
