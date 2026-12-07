import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAllDocuments } from "yaml";
import { splitFlow } from "../src/flow.ts";

const flow = `appId: com.example.app
---
- launchApp
- tapOn: Settings
- waitForAnimationToEnd
- takeScreenshot: settings
- tapOn: Edit
- takeScreenshot:
    path: settings-edit
- takeScreenshot: settings-edit-again
- tapOn: Done
`;

const commandsOf = (yaml: string) => parseAllDocuments(yaml).at(-1)!.toJS();

test("splits at each takeScreenshot, keeps the header, drops the tail", () => {
  const { segments } = splitFlow(flow);
  assert.deepEqual(segments.map((s) => s.screen), ["settings", "settings-edit", "settings-edit-again"]);
  assert.deepEqual(commandsOf(segments[0]!.yaml), ["launchApp", { tapOn: "Settings" }, "waitForAnimationToEnd"]);
  assert.match(segments[0]!.yaml, /^appId: com.example.app\n---\n/);
  assert.deepEqual(commandsOf(segments[1]!.yaml), [{ tapOn: "Edit" }]);
  assert.equal(segments[2]!.commandCount, 0);
});

test("rejects screen names that are not safe file names, and duplicates", () => {
  assert.throws(() => splitFlow("appId: a\n---\n- takeScreenshot: ../evil\n"), /screen name/);
  assert.throws(() => splitFlow("appId: a\n---\n- takeScreenshot: a\n- takeScreenshot: a\n"), /duplicate/);
});

test("a flow without screenshots has no segments", () => {
  assert.deepEqual(splitFlow("appId: a\n---\n- launchApp\n").segments, []);
});

test("a comment-only header is dropped, not written as null", () => {
  const { segments } = splitFlow("# just a comment\n---\n- launchApp\n- takeScreenshot: home\n");
  assert.equal(segments[0]?.yaml.startsWith("---\n"), true, segments[0]?.yaml);
});

test("a trailing --- keeps the commands; more than header + commands is an error", () => {
  assert.equal(splitFlow("appId: x\n---\n- takeScreenshot: home\n---\n").segments.length, 1);
  assert.throws(() => splitFlow("appId: x\n---\n- takeScreenshot: a\n---\n- takeScreenshot: b\n"), /header/);
});

test("the document before --- must be a header mapping, not commands or a scalar", () => {
  assert.throws(() => splitFlow("- takeScreenshot: a\n---\n- takeScreenshot: b\n"), /header/);
  assert.throws(() => splitFlow("foo\n---\n- takeScreenshot: a\n"), /header/);
});
