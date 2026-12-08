import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { annotate, compare, compareGap, type Annotation } from "../src/annotate.ts";
import { png } from "./helpers.ts";

const px = (buf: Buffer, x: number, y: number) => {
  const img = PNG.sync.read(buf);
  const i = (y * img.width + x) * 4;
  return [...img.data.subarray(i, i + 3)];
};
const white = png(200, 300, [255, 255, 255]);

test("annotate draws the box outline and the badge in the severity colour", () => {
  // rect [20,40,30,30] pt at scale 2 -> 60x60 px at (40,80); stroke 6 px, so the outline starts at (34,74).
  const out = annotate(white, [{ rect: [20, 40, 30, 30], severity: "error" }], 2);
  assert.deepEqual(px(out, 70, 77), [0xe5, 0x48, 0x4d]); // top edge midpoint
  assert.deepEqual(px(out, 70, 110), [255, 255, 255]); // inside the rect is untouched
  assert.deepEqual(px(out, 36, 74), [0xe5, 0x48, 0x4d]); // badge body, left of the digit
});

test("warn is amber, info and suggest are blue", () => {
  const colour = (severity: Annotation["severity"]) =>
    px(annotate(white, [{ rect: [20, 40, 30, 30], severity }], 2), 70, 77);
  assert.deepEqual(colour("warn"), [0xf5, 0xa5, 0x24]);
  assert.deepEqual(colour("info"), [0x00, 0x90, 0xff]);
  assert.deepEqual(colour("suggest"), [0x00, 0x90, 0xff]);
});

test("badges 1..12 render, including rects that hang off the image", () => {
  const findings: Annotation[] = Array.from({ length: 12 }, (_, i) => ({ rect: [i * 10 - 5, i * 20 - 5, 40, 40], severity: "warn" }));
  assert.doesNotThrow(() => annotate(white, findings, 1));
  assert.doesNotThrow(() => annotate(white, findings, 3));
});

test("compare is before + gap + after wide, padded to the taller image, with an arrow and checks", () => {
  const before = png(100, 120, [255, 255, 255]);
  const after = png(80, 200, [255, 255, 255]);
  const out = compare(before, after, { beforeFindings: [{ rect: [10, 10, 20, 20], severity: "error" }], fixedRects: [[10, 10, 20, 20]], pixelScale: 1 });
  const img = PNG.sync.read(out);
  assert.equal(img.width, 100 + compareGap(1) + 80);
  assert.equal(img.height, 200);
  assert.deepEqual(px(out, 50, 190), [0xf2, 0xf2, 0xf2]); // padding below the shorter image
  assert.deepEqual(px(out, 100 + Math.round(compareGap(1) * 0.5), 100), [0x8b, 0x8d, 0x98]); // arrow shaft
  const green = [...Array(img.width * img.height).keys()].some((n) => {
    const i = n * 4;
    return n % img.width >= 100 + compareGap(1) && img.data[i] === 0x30 && img.data[i + 1] === 0xa4 && img.data[i + 2] === 0x6c;
  });
  assert.ok(green, "a green check badge sits on the after image");
});
