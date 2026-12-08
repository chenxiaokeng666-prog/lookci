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

const nestedHeader = "appId: a\n---\n";

test("rejects takeScreenshot nested in inline runFlow commands", () => {
  const yaml = `${nestedHeader}- runFlow:\n    commands:\n      - tapOn: Go\n      - takeScreenshot: nested\n`;
  assert.throws(() => splitFlow(yaml), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /runFlow/);
    assert.match(err.message, /top level/);
    return true;
  });
});

test("rejects takeScreenshot nested in inline repeat commands", () => {
  const yaml = `${nestedHeader}- repeat:\n    times: 2\n    commands:\n      - takeScreenshot: nested\n`;
  assert.throws(() => splitFlow(yaml), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /repeat/);
    assert.match(err.message, /top level/);
    return true;
  });
});

test("rejects takeScreenshot nested in inline retry commands", () => {
  const yaml = `${nestedHeader}- retry:\n    maxRetries: 2\n    commands:\n      - takeScreenshot:\n          path: nested\n`;
  assert.throws(() => splitFlow(yaml), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /retry/);
    assert.match(err.message, /top level/);
    return true;
  });
});

test("a nested flow without a screenshot still splits at the top-level screenshot", () => {
  const yaml = `${nestedHeader}- runFlow:\n    commands:\n      - tapOn: Go\n- repeat:\n    times: 2\n    commands:\n      - launchApp\n- retry:\n    maxRetries: 1\n    commands:\n      - waitForAnimationToEnd\n- takeScreenshot: top\n`;
  const { segments } = splitFlow(yaml);
  assert.deepEqual(segments.map((s) => s.screen), ["top"]);
  assert.deepEqual(commandsOf(segments[0]!.yaml), [
    { runFlow: { commands: [{ tapOn: "Go" }] } },
    { repeat: { times: 2, commands: ["launchApp"] } },
    { retry: { maxRetries: 1, commands: ["waitForAnimationToEnd"] } },
  ]);
});

test("runFlow file references are not followed and do not throw", () => {
  const stringRef = `${nestedHeader}- runFlow: other.yaml\n- takeScreenshot: top\n`;
  const objectRef = `${nestedHeader}- runFlow:\n    file: other.yaml\n- takeScreenshot: top\n`;
  assert.deepEqual(splitFlow(stringRef).segments.map((s) => s.screen), ["top"]);
  assert.deepEqual(splitFlow(objectRef).segments.map((s) => s.screen), ["top"]);
});

test("ordinary parameters and text that say takeScreenshot are not screenshot commands", () => {
  const yaml = `${nestedHeader}- runFlow:\n    commands:\n      - tapOn: takeScreenshot\n      - inputText: "takeScreenshot"\n- takeScreenshot: top\n`;
  const { segments } = splitFlow(yaml);
  assert.deepEqual(segments.map((s) => s.screen), ["top"]);
  assert.deepEqual(commandsOf(segments[0]!.yaml), [
    { runFlow: { commands: [{ tapOn: "takeScreenshot" }, { inputText: "takeScreenshot" }] } },
  ]);
});

test("a screenshot deeper inside nested inline commands names the top-level command", () => {
  const yaml = `${nestedHeader}- runFlow:\n    commands:\n      - repeat:\n          times: 2\n          commands:\n            - retry:\n                maxRetries: 1\n                commands:\n                  - takeScreenshot: deep\n`;
  assert.throws(() => splitFlow(yaml), (err: unknown) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /runFlow/);
    assert.doesNotMatch(err.message, /repeat|retry/);
    assert.match(err.message, /top level/);
    return true;
  });
});
