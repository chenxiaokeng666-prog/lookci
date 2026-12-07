import { test } from "node:test";
import assert from "node:assert/strict";
import { fingerprintId, type Fingerprint } from "../src/fingerprint.ts";

const fp: Fingerprint = { platform: "ios", device: "iPhone 16", runtime: "iOS 18.2", xcode: "16.2", macos: "15.2", arch: "arm64" };

test("fingerprint id is 12 hex chars and ignores key order", () => {
  const reordered = Object.fromEntries(Object.entries(fp).reverse()) as Fingerprint;
  assert.match(fingerprintId(fp), /^[0-9a-f]{12}$/);
  assert.equal(fingerprintId(reordered), fingerprintId(fp));
});

test("any environment change gives a new id", () => {
  for (const key of Object.keys(fp) as (keyof Fingerprint)[]) {
    assert.notEqual(fingerprintId({ ...fp, [key]: fp[key] + "x" }), fingerprintId(fp), key);
  }
});
