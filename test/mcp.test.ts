import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { A11yNode } from "../src/a11y.ts";
import { createServer } from "../src/mcp.ts";
import { openStore } from "../src/store.ts";
import { png } from "./helpers.ts";

const fp = { platform: "ios" as const, device: "iPhone 16", runtime: "iOS 18.2", xcode: "16.2", macos: "15.2", arch: "arm64" };
const tree: A11yNode = { role: "other", frame: { x: 0, y: 0, width: 10, height: 10 }, children: [{ role: "button", frame: { x: 0, y: 0, width: 10, height: 10 } }] };

async function connect() {
  const store = openStore(join(await mkdtemp(join(tmpdir(), "lookci-mcp-")), ".lookci"));
  const runId = await store.createRun({ fingerprint: fp, partial: false });
  await store.writeScreen(runId, "home", { png: png(10, 10, [255, 255, 255]), tree, stable: true });
  await store.finishRun(runId);
  const captured: unknown[] = [];
  const server = createServer({
    store,
    getConfig: async () => undefined,
    capture: async (opts) => {
      captured.push(opts);
      return { runId, screens: [{ key: "home", stable: true }] };
    },
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });
  const textOf = (r: Awaited<ReturnType<typeof call>>) => (r.content as { type: string; text?: string }[])[0]?.text ?? "";
  return { client, store, runId, captured, call, textOf };
}

test("exposes exactly the six tools and never an approve/accept tool", async () => {
  const { client } = await connect();
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["audit", "capture", "diff", "explain_intent", "review", "screen"]);
});

test("review runs the four checks over the stored run and says when pixel had no baseline", async () => {
  const { call, textOf } = await connect();
  assert.equal(
    textOf(await call("review")),
    [
      "4 checks, 2 findings",
      "home  error  a11y   0,0 10×10 pt  button has no label",
      "home  warn   a11y   0,0 10×10 pt  button target 10×10 pt, under 44",
      "pixel skipped, no baseline: home",
    ].join("\n"),
  );
});

test("capture passes its arguments through and summarises the run", async () => {
  const { call, captured, textOf, runId } = await connect();
  const r = await call("capture", { screens: ["home"] });
  assert.deepEqual(captured, [{ screens: ["home"] }]);
  assert.match(textOf(r), new RegExp(runId));
});

test("diff returns the text report; audit reports findings", async () => {
  const { call, textOf } = await connect();
  assert.match(textOf(await call("diff")), /home\s+NEW \(no baseline\)/);
  assert.match(textOf(await call("audit")), /missing-label {2}button/);
});

test("screen returns a PNG image; unknown screens are tool errors, not crashes", async () => {
  const { call } = await connect();
  const img = await call("screen", { screen: "home", kind: "current" });
  assert.equal((img.content as { type: string; mimeType?: string }[])[0]?.mimeType, "image/png");
  const bad = await call("screen", { screen: "nope", kind: "current" });
  assert.equal(bad.isError, true);
});

test("explain_intent stores the note on the run", async () => {
  const { call, store, runId } = await connect();
  await call("explain_intent", { screen: "home", note: "New empty state" });
  assert.deepEqual(await store.readIntent(runId), { home: "New empty state" });
});
