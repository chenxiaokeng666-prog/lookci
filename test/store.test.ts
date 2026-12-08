import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { A11yNode } from "../src/a11y.ts";
import { auditRun, compareRun, maskRects, openStore } from "../src/store.ts";
import type { Fingerprint } from "../src/fingerprint.ts";
import { png } from "./helpers.ts";

const fp: Fingerprint = { platform: "ios", device: "iPhone 16", runtime: "iOS 18.2", xcode: "16.2", macos: "15.2", arch: "arm64" };
const W: [number, number, number] = [255, 255, 255];
// 10x10 pt screen rendered at 1x; "clock" sits at (0,0) 4x4
const tree = (label: string, clock = "12:00"): A11yNode => ({
  role: "other", frame: { x: 0, y: 0, width: 10, height: 10 },
  children: [
    { role: "button", label, id: "save", frame: { x: 5, y: 5, width: 5, height: 5 } },
    { role: "text", label: clock, id: "clock", frame: { x: 0, y: 0, width: 4, height: 4 } },
  ],
});

async function freshStore() {
  return openStore(join(await mkdtemp(join(tmpdir(), "lookci-")), ".lookci"));
}

async function run(store: Awaited<ReturnType<typeof freshStore>>, screens: Record<string, { png: Buffer; tree: A11yNode }>, partial = false) {
  const runId = await store.createRun({ fingerprint: fp, partial });
  for (const [key, s] of Object.entries(screens)) await store.writeScreen(runId, key, { ...s, stable: true });
  await store.finishRun(runId);
  return runId;
}

test("first run: everything is new and the fingerprint has no baselines", async () => {
  const store = await freshStore();
  const runId = await run(store, { home: { png: png(10, 10, W), tree: tree("Save") } });
  const r = await compareRun(store, { runId });
  assert.equal(r.noBaselineFor?.length, 12);
  assert.deepEqual(r.results.map((x) => [x.screen, x.status]), [["home", "new"]]);
});

test("after accept: unchanged, changed (pixels + semantic), masked noise ignored, missing", async () => {
  const store = await freshStore();
  const first = await run(store, {
    home: { png: png(10, 10, W), tree: tree("Save") },
    profile: { png: png(10, 10, W), tree: tree("Save") },
    gone: { png: png(10, 10, W), tree: tree("Save") },
  });
  assert.deepEqual(await store.accept(first), { accepted: ["gone", "home", "profile"], removed: [] });

  const second = await run(store, {
    home: { png: png(10, 10, W, [{ x: 5, y: 5, w: 5, h: 5, rgb: [0, 0, 0] }]), tree: tree("Submit") },
    profile: { png: png(10, 10, W, [{ x: 0, y: 0, w: 4, h: 4, rgb: [0, 0, 0] }]), tree: tree("Save", "12:01") }, // clock pixels + label only
  });
  const r = await compareRun(store, { runId: second, masks: ["clock"] });
  assert.equal(r.noBaselineFor, undefined);
  assert.deepEqual(r.results.map((x) => [x.screen, x.status]), [["gone", "missing"], ["home", "changed"], ["profile", "unchanged"]]);
  const home = r.results.find((x) => x.screen === "home")!;
  assert.equal(home.pixelRatio, 0.25);
  assert.equal(home.changes[0]?.kind, "changed");
  assert.ok((await store.readScreen(second, "home", "diff")).length > 0, "diff image written");
});

test("partial runs never report missing screens; latest run is the default", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { a: { png: png(10, 10, W), tree: tree("Save") }, b: { png: png(10, 10, W), tree: tree("Save") } }));
  await run(store, { a: { png: png(10, 10, W), tree: tree("Save") } }, true);
  const r = await compareRun(store, {});
  assert.deepEqual(r.results.map((x) => [x.screen, x.status]), [["a", "unchanged"]]);
});

test("store rejects unsafe screen keys and unknown run ids", async () => {
  const store = await freshStore();
  const runId = await run(store, {});
  await assert.rejects(store.writeScreen(runId, "../x", { png: png(1, 1, W), tree: tree("x"), stable: true }), /screen/);
  await assert.rejects(store.readRun("../../etc"), /run/);
});

test("intent notes are stored per screen", async () => {
  const store = await freshStore();
  const runId = await run(store, { home: { png: png(10, 10, W), tree: tree("Save") } });
  await store.writeIntent(runId, "home", "Renamed Save to Submit per design");
  assert.deepEqual(await store.readIntent(runId), { home: "Renamed Save to Submit per design" });
});

const plain = () => ({ png: png(10, 10, W), tree: tree("Save") });

test("readBaseline rejects unsafe screen keys", async () => {
  const store = await freshStore();
  await assert.rejects(store.readBaseline("abc", "../../x"), /screen/);
});

test("screens named like Object.prototype members are plain screens", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { constructor: plain(), home: plain() }));
  const r = await compareRun(store, { runId: await run(store, { home: plain() }) });
  assert.deepEqual(r.results.map((x) => [x.screen, x.status]), [["constructor", "missing"], ["home", "unchanged"]]);
  await assert.rejects(store.writeIntent(undefined, "toString", "x"), /no screen/);
});

test("an unfinished or unreadable newest run is never silently skipped for an older one", async () => {
  const store = await freshStore();
  const done = await run(store, { home: plain() });
  const crashed = await store.createRun({ fingerprint: fp, partial: false }); // crashed capture
  await assert.rejects(store.readRun(), /latest capture .* did not finish/);
  await assert.rejects(compareRun(store, {}), /latest capture .* did not finish/);
  assert.equal((await store.readRun(done)).runId, done);
  await writeFile(join(store.root, "runs", crashed, "run.json"), "{not json");
  await assert.rejects(store.readRun(), new RegExp(`latest run \\(${crashed}\\) has a corrupt run.json`));
  // A capture that has made its folder but not yet written run.json is still running, not corrupt.
  await mkdir(join(store.root, "runs", "2999-01-01T00-00-00-000Z"));
  await assert.rejects(store.readRun(), /latest capture \(2999-01-01T00-00-00-000Z\) did not finish/);
});

test("folders in runs/ that aren't run ids never become the default run", async () => {
  const store = await freshStore();
  const done = await run(store, { home: plain() });
  await mkdir(join(store.root, "runs", "backup"));
  await mkdir(join(store.root, "runs", "old-runs"));
  assert.equal((await store.readRun()).runId, done);
});

test("accepting a full run drops baselines for screens that no longer exist; a named key can drop one", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { a: plain(), b: plain(), c: plain() }));
  assert.deepEqual(await store.accept(await run(store, { a: plain(), b: plain() })), { accepted: ["a", "b"], removed: ["c"] });
  assert.deepEqual(await store.accept(await run(store, { a: plain() }, true), ["b"]), { accepted: [], removed: ["b"] });
  assert.deepEqual(await store.baselineKeys((await store.readRun()).fingerprintId), ["a"]);
  await assert.rejects(store.accept(undefined, ["zzz"]), /no screen/);
});

test("a diff image never overwrites another screen's capture (foo vs foo.diff)", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { foo: plain(), "foo.diff": plain() }));
  const dark = { png: png(10, 10, [0, 0, 0]), tree: tree("Save") };
  const r = await compareRun(store, { runId: await run(store, { foo: dark, "foo.diff": plain() }) });
  assert.deepEqual(r.results.map((x) => [x.screen, x.status]), [["foo", "changed"], ["foo.diff", "unchanged"]]);
});

test("a mask hides the whole subtree of the masked element", async () => {
  const store = await freshStore();
  const withBanner = (msg: string): A11yNode => ({
    ...tree("Save"),
    children: [...tree("Save").children!, { role: "other", id: "banner", frame: { x: 0, y: 6, width: 4, height: 4 }, children: [{ role: "text", label: msg, frame: { x: 0, y: 6, width: 4, height: 4 } }] }],
  });
  await store.accept(await run(store, { home: { png: png(10, 10, W), tree: withBanner("Synced 1m ago") } }));
  const r = await compareRun(store, { runId: await run(store, { home: { png: png(10, 10, W), tree: withBanner("Synced 2m ago") } }), masks: ["banner"] });
  assert.equal(r.results[0]?.status, "unchanged");
});

test("an unfinished run can't be accepted, so it never deletes baselines", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { a: plain(), b: plain() }));
  const crashed = await store.createRun({ fingerprint: fp, partial: false });
  await store.writeScreen(crashed, "a", { ...plain(), stable: true });
  await assert.rejects(store.accept(crashed), /did not finish/);
  assert.deepEqual(await store.baselineKeys((await store.readRun(crashed)).fingerprintId), ["a", "b"]);
});

test("stray files in the baseline folder are ignored; an empty key list is an error", async () => {
  const store = await freshStore();
  const r = await run(store, { a: plain() });
  await store.accept(r);
  const dir = join(store.root, "baselines", (await store.readRun()).fingerprintId);
  await writeFile(join(dir, "bad name.png"), "x");
  assert.deepEqual(await store.baselineKeys((await store.readRun()).fingerprintId), ["a"]);
  assert.equal((await compareRun(store, {})).results.length, 1);
  await assert.rejects(store.accept(r, []), /No screens/);
});

test("a corrupt intent.json is an error, never silently overwritten", async () => {
  const store = await freshStore();
  const r = await run(store, { a: plain() });
  await writeFile(join(store.root, "runs", r, "intent.json"), "{oops");
  await assert.rejects(store.writeIntent(r, "a", "x"));
  assert.equal(await readFile(join(store.root, "runs", r, "intent.json"), "utf8"), "{oops");
});

test("masking the root element hides the whole tree", async () => {
  const store = await freshStore();
  const rooted = (label: string): A11yNode => ({ ...tree(label), id: "root" });
  await store.accept(await run(store, { home: { png: png(10, 10, W), tree: rooted("Save") } }));
  const r = await compareRun(store, { runId: await run(store, { home: { png: png(10, 10, W), tree: rooted("Submit") } }), masks: ["root"] });
  assert.equal(r.results[0]?.status, "unchanged");
});

test("an unfinished run can't be compared", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { a: plain() }));
  const crashed = await store.createRun({ fingerprint: fp, partial: false });
  await assert.rejects(compareRun(store, { runId: crashed }), /did not finish/);
});

test("a size change removes a stale diff image and is reported", async () => {
  const store = await freshStore();
  await store.accept(await run(store, { a: plain() }));
  const r = await run(store, { a: { png: png(10, 10, [0, 0, 0]), tree: tree("Save") } });
  await compareRun(store, { runId: r });
  await readFile(join(store.root, "runs", r, "diffs", "a.png"));
  await store.accept(await run(store, { a: { png: png(12, 12, W), tree: tree("Save") } }));
  const again = await compareRun(store, { runId: r });
  assert.equal(again.results[0]?.sizeMismatch, true);
  await assert.rejects(readFile(join(store.root, "runs", r, "diffs", "a.png")));
});

test("run.json is a trust boundary: unsafe screen keys and unfinished runs are refused everywhere", async () => {
  const store = await freshStore();
  const r = await run(store, { a: plain() });
  const file = join(store.root, "runs", r, "run.json");
  const meta = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, JSON.stringify({ ...meta, screens: { "../x": { stable: true } } }));
  await assert.rejects(store.readRun(r), /Invalid screen/);
  const crashed = await store.createRun({ fingerprint: fp, partial: false });
  await store.writeScreen(crashed, "a", { ...plain(), stable: true });
  await assert.rejects(auditRun(store, crashed), /did not finish/);
  await assert.rejects(store.writeIntent(crashed, "a", "x"), /did not finish/);
});

test("run.json fields are validated: runId must match its folder, ids are strings, screens is an object of objects", async () => {
  const store = await freshStore();
  const W2 = png(10, 10, W);
  const r = await run(store, { home: { png: W2, tree: tree("Save") } });
  const other = await run(store, { home: { png: W2, tree: tree("Save") } });
  const file = join(store.root, "runs", r, "run.json");
  const good = JSON.parse(await readFile(file, "utf8"));
  const bad = [
    { runId: other }, // would redirect reads, intent and accept to another run
    { runId: "../x" },
    { runId: null },
    { fingerprintId: "../../x" },
    { fingerprintId: null },
    { screens: null },
    { screens: ["home"] },
    { screens: { home: null } },
  ];
  for (const patch of bad) {
    await writeFile(file, JSON.stringify({ ...good, ...patch }));
    await assert.rejects(store.readRun(r), /run\.json|Invalid/, JSON.stringify(patch));
  }
  await writeFile(file, "null");
  await assert.rejects(store.readRun(r), /run\.json/);
});

test("maskRects falls back to max descendant width when root frame is empty (0x0)", () => {
  const zeroRoot: A11yNode = {
    role: "other",
    frame: { x: 0, y: 0, width: 0, height: 0 },
    children: [
      {
        role: "other",
        frame: { x: 0, y: 0, width: 390, height: 844 },
        children: [{ role: "text", id: "ts", label: "12:00", frame: { x: 16, y: 20, width: 100, height: 30 } }],
      },
    ],
  };
  assert.deepEqual(maskRects(zeroRoot, new Set(["ts"]), 1170), [{ x: 48, y: 60, width: 300, height: 90 }]);
});

test("D25: a batch is every run of the latest capture; a failed or missing run makes it unusable, an explicit run id still works", async () => {
  const store = await freshStore();
  const batch = { id: "2026-01-01T00-00-00-000Z", size: 3 };
  const shot = { png: png(10, 10, W), tree: tree("Save"), stable: true };
  const make = async (device: string, finish = true) => {
    const runId = await store.createRun({ fingerprint: { ...fp, device }, partial: false, batch });
    await store.writeScreen(runId, "home", shot);
    if (finish) await store.finishRun(runId);
    return runId;
  };
  const a = await make("iPhone 17e");
  const b = await make("iPhone 17 Pro");
  await assert.rejects(store.latestBatch(), /planned 3 run\(s\) but only 2/);
  assert.deepEqual((await store.targetRuns(a)).map((r) => r.runId), [a], "an explicit run id is one run");
  const c = await make("iPhone 17 Pro Max", false);
  await assert.rejects(store.latestBatch(), /did not finish/);
  await store.finishRun(c);
  assert.deepEqual((await store.latestBatch()).map((r) => r.runId), [a, b, c]);
  // A plain capture after it is its own latest run; older batches never leak in.
  const solo = await run(store, { home: { png: png(10, 10, W), tree: tree("Save") } });
  assert.deepEqual((await store.targetRuns()).map((r) => r.runId), [solo]);
});
