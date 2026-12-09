import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { changeMask, diffPixels } from "../src/pixel.ts";
import { png } from "./helpers.ts";

const W: [number, number, number] = [255, 255, 255];
const K: [number, number, number] = [0, 0, 0];

test("identical images: 0 changed pixels", () => {
  const r = diffPixels(png(10, 10, W), png(10, 10, W));
  assert.equal(r.changedPixels, 0);
  assert.equal(r.ratio, 0);
});

test("a 2x5 block on 10x10 is 10%, and the diff image marks it", () => {
  const r = diffPixels(png(10, 10, W), png(10, 10, W, [{ x: 0, y: 0, w: 2, h: 5, rgb: K }]));
  assert.equal(r.changedPixels, 10);
  assert.equal(r.ratio, 0.1);
  assert.ok(r.diffPng && PNG.sync.read(r.diffPng).width === 10);
});

test("masked regions are ignored in both images", () => {
  const r = diffPixels(png(10, 10, W, [{ x: 0, y: 0, w: 3, h: 3, rgb: [9, 9, 9] }]), png(10, 10, W, [{ x: 0, y: 0, w: 3, h: 3, rgb: K }]), {
    masks: [{ x: 0, y: 0, width: 3, height: 3 }],
  });
  assert.equal(r.changedPixels, 0);
});

test("different sizes count as fully changed, never throw", () => {
  const r = diffPixels(png(10, 10, W), png(10, 12, W));
  assert.equal(r.ratio, 1);
  assert.equal(r.sizeMismatch, true);
});

test("changed regions are computed only when asked", () => {
  const a = png(10, 10, W);
  const b = png(10, 10, W, [{ x: 0, y: 0, w: 2, h: 2, rgb: K }]);
  assert.equal(diffPixels(a, b).regions, undefined);
  assert.deepEqual(diffPixels(a, b, { regions: true }).regions, [{ x: 0, y: 0, width: 2, height: 2 }]);
});

test("changeMask keeps only changed pixels (red on transparent) and merges changed rows into bands", () => {
  const diff = diffPixels(png(10, 40, W), png(10, 40, W, [{ x: 0, y: 2, w: 1, h: 2, rgb: K }, { x: 5, y: 8, w: 1, h: 1, rgb: K }, { x: 0, y: 30, w: 1, h: 1, rgb: K }])).diffPng!;
  const { png: out, bands } = changeMask(diff);
  const m = PNG.sync.read(out);
  assert.deepEqual([...m.data.subarray(0, 4)], [0, 0, 0, 0]); // unchanged pixel: transparent
  const i = (2 * 10 + 0) * 4;
  assert.deepEqual([...m.data.subarray(i, i + 4)], [255, 0, 0, 255]);
  assert.deepEqual(bands, [[2, 9], [30, 31]]); // rows 2–3 and 8 are closer than 8 px apart: one band
});
