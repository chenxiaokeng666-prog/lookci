import { PNG } from "pngjs";

/** Solid-colour PNG with optional painted rects, for pixel tests. */
export function png(
  width: number,
  height: number,
  rgb: [number, number, number],
  rects: { x: number; y: number; w: number; h: number; rgb: [number, number, number] }[] = [],
): Buffer {
  const img = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const r = rects.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
      const [cr, cg, cb] = r ? r.rgb : rgb;
      const i = (y * width + x) * 4;
      img.data[i] = cr;
      img.data[i + 1] = cg;
      img.data[i + 2] = cb;
      img.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(img);
}
