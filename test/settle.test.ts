import { test } from "node:test";
import assert from "node:assert/strict";
import { settle } from "../src/settle.ts";

const camera = (frames: string[]) => {
  let i = 0;
  return async () => Buffer.from(frames[Math.min(i++, frames.length - 1)]!);
};
const same = (a: Buffer, b: Buffer) => a.equals(b);
const noWait = async () => {};

test("returns the first frame that equals the previous one", async () => {
  const r = await settle({ shoot: camera(["a", "b", "c", "c", "d"]), same, wait: noWait });
  assert.equal(r.stable, true);
  assert.equal(r.png.toString(), "c");
  assert.equal(r.shots, 4);
});

test("gives up after maxShots and flags unstable, keeping the last frame", async () => {
  const r = await settle({ shoot: camera(["1", "2", "3", "4", "5", "6", "7", "8", "9"]), same, wait: noWait, maxShots: 8 });
  assert.equal(r.stable, false);
  assert.equal(r.shots, 8);
  assert.equal(r.png.toString(), "8");
});
