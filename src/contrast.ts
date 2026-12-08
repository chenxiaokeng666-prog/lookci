// WCAG contrast of one text frame, sampled from the screenshot (D21). Pure: pixels in, a ratio or undefined out.
import type { Frame } from "./a11y.ts";

type Image = { data: Uint8Array; width: number; height: number };

const BACKGROUND_SHARE = 0.6; // below this the frame sits on a gradient or photo, and "the background" is not one colour
const GLYPH_MIN_SHARE = 0.01;
const GLYPH_MIN_PIXELS = 8;
const GLYPH_PERCENTILE = 0.1; // 90th-percentile pixel by distance from the background: the glyph core, not anti-aliasing or a stray icon pixel
const SAME_COLOUR = 8; // max channel difference still counted as background

const linear = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
export const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Contrast between a text frame's foreground and background, from image pixels.
 * Conservative by design: the foreground is the 90th-percentile pixel by distance from the background, so
 * anti-aliasing and neighbouring icons push the ratio up, never down. `undefined` means the pixels cannot tell.
 * shortcut: text over a photo or gradient (no 60% background colour) and text with no visible glyph pixels are skipped; upgrade by clustering in Lab.
 */
export function textContrast(img: Image, rect: Frame): number | undefined {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(img.width, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(img.height, Math.ceil(rect.y + rect.height));
  const total = (x1 - x0) * (y1 - y0);
  if (x1 <= x0 || y1 <= y0 || total < 24) return undefined;

  const counts = new Map<number, number>();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      const key = (img.data[i]! << 16) | (img.data[i + 1]! << 8) | img.data[i + 2]!;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const [bgKey, bgCount] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
  if (bgCount < total * BACKGROUND_SHARE) return undefined;
  const [br, bg, bb] = [bgKey >> 16, (bgKey >> 8) & 255, bgKey & 255];
  const bgLum = luminance(br!, bg!, bb!);

  const distances: { d: number; lum: number }[] = [];
  for (const [key, n] of counts) {
    const [r, g, b] = [key >> 16, (key >> 8) & 255, key & 255];
    if (Math.max(Math.abs(r - br!), Math.abs(g - bg!), Math.abs(b - bb!)) <= SAME_COLOUR) continue;
    const lum = luminance(r!, g!, b!);
    for (let i = 0; i < n; i++) distances.push({ d: Math.abs(lum - bgLum), lum });
  }
  if (distances.length < Math.max(GLYPH_MIN_PIXELS, total * GLYPH_MIN_SHARE)) return undefined;
  distances.sort((a, b) => b.d - a.d);
  return contrastRatio(distances[Math.floor(distances.length * GLYPH_PERCENTILE)]!.lum, bgLum);
}
