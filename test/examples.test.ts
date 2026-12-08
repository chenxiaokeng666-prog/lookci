import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

test("CI example uploads the hidden .lookci folders", () => {
  const wf = parse(readFileSync(new URL("../examples/github-actions.yml", import.meta.url), "utf8"));
  const uploads = Object.values(wf.jobs).flatMap((job: any) => job.steps)
    .filter((s: any) => String(s.uses).startsWith("actions/upload-artifact") && String(s.with?.path).startsWith(".lookci"));
  assert.ok(uploads.length >= 2);
  // upload-artifact v4.4+ skips hidden files unless told otherwise, so these would upload nothing
  for (const s of uploads) assert.equal(s.with["include-hidden-files"], true, s.name);
});
