import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { diffPixels } from "../src/pixel.ts";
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
