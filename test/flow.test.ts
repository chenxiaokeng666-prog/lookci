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
