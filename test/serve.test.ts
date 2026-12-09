import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDecision, serveReview, type Decision } from "../src/serve.ts";

const screens = ["home", "checkout", "gone"];

test("parseDecision: page screens only, each decided once, notes capped and flattened", () => {
  assert.deepEqual(parseDecision({ accept: ["home"], decline: [{ screen: "checkout", note: " price\noverlaps\u001b[31m " }] }, screens), {
    accept: ["home"],
    decline: [{ screen: "checkout", note: "price overlaps [31m" }],
  });
  assert.deepEqual(parseDecision({ accept: [], decline: [{ screen: "gone", note: "" }] }, screens), { accept: [], decline: [{ screen: "gone", note: "" }] });
  const bad: [unknown, RegExp][] = [
    [null, /decision/],
    [{ accept: "home", decline: [] }, /decision/],
    [{ accept: [], decline: [] }, /nothing/i],
    [{ accept: ["nope"], decline: [] }, /nope/],
    [{ accept: ["__proto__"], decline: [] }, /__proto__/],
    [{ accept: ["home", "home"], decline: [] }, /once/],
    [{ accept: ["home"], decline: [{ screen: "home", note: "x" }] }, /once/],
    [{ accept: [], decline: [{ screen: "home", note: "x".repeat(2001) }] }, /2000/],
    [{ accept: [], decline: [{ screen: "home", note: 5 }] }, /decision/],
  ];
  for (const [body, msg] of bad) assert.throws(() => parseDecision(body, screens), msg, JSON.stringify(body));
});

type Res = { status: number; body: string; headers: Record<string, string | string[] | undefined> };
function call(port: number, path: string, opts: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: opts.method ?? "GET", headers: { host: `127.0.0.1:${port}`, ...opts.headers } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode!, body, headers: res.headers }));
    });
    req.on("error", reject);
    req.end(opts.body);
  });
}

async function start(decide: (d: Decision) => Promise<string[]> = async (d) => d.accept.map((s) => `accepted: ${s}`)) {
  const dir = await mkdtemp(join(tmpdir(), "lookci-serve-"));
  await writeFile(join(dir, "home.png"), "PNGDATA");
  await writeFile(join(dir, "secret.txt"), "nope");
  const s = await serveReview({ dir, srcs: ["home.png", "masks/missing.png"], screens, page: (token) => `<p>${token}</p>`, decide });
  const port = Number(new URL(s.url).port);
  const token = /<p>(.+)<\/p>/.exec((await call(port, "/")).body)![1]!;
  return { s, port, token, origin: `http://127.0.0.1:${port}` };
}

test("serveReview: binds loopback, serves the page and listed images only, checks Host", async (t) => {
  const { s, port, token } = await start();
  t.after(() => s.close());
  assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.match(token, /^[0-9a-f]{32}$/);
  const page = await call(port, "/");
  assert.equal(page.status, 200);
  assert.match(String(page.headers["content-security-policy"]), /frame-ancestors 'none'/);
  const img = await call(port, "/home.png");
  assert.equal(img.status, 200);
  assert.equal(img.headers["content-type"], "image/png");
  assert.equal(img.body, "PNGDATA");
  assert.equal((await call(port, "/secret.txt")).status, 404);
  assert.equal((await call(port, "/../secret.txt")).status, 404);
  assert.equal((await call(port, "/masks/missing.png")).status, 404); // listed but not on disk
  // DNS rebinding: a page on evil.example resolving to 127.0.0.1 still sends its own Host.
  assert.equal((await call(port, "/", { headers: { host: "evil.example" } })).status, 403);
  assert.equal((await call(port, "/", { headers: { host: `localhost:${port}` } })).status, 200);
});

test("serveReview: /decide needs the token, a same-origin Origin and a valid decision; one decision ends it", async (t) => {
  const seen: Decision[] = [];
  const { s, port, token, origin } = await start(async (d) => {
    seen.push(d);
    return [...d.accept.map((x) => `accepted: ${x}`), ...d.decline.map((x) => `declined: ${x.screen} — ${x.note}`)];
  });
  t.after(() => s.close());
  const body = JSON.stringify({ accept: ["home"], decline: [{ screen: "checkout", note: "price overlaps" }] });
  const post = (headers: Record<string, string>, b = body) => call(port, "/decide", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: b });
  assert.equal((await call(port, "/decide", { method: "OPTIONS", headers: { origin: "http://evil.example" } })).status, 405);
  assert.equal((await post({ origin })).status, 403); // no token
  assert.equal((await post({ origin, "x-lookci-token": "0".repeat(32) })).status, 403);
  assert.equal((await post({ origin: "http://evil.example", "x-lookci-token": token })).status, 403);
  assert.equal((await post({ "x-lookci-token": token })).status, 403); // no Origin
  const bad = await post({ origin, "x-lookci-token": token }, JSON.stringify({ accept: ["nope"], decline: [] }));
  assert.equal(bad.status, 400);
  assert.match(JSON.parse(bad.body).error, /nope/);
  assert.equal((await post({ origin, "x-lookci-token": token }, "x".repeat(70_000))).status, 413);
  assert.equal(seen.length, 0);

  const ok = await post({ origin, "x-lookci-token": token });
  assert.equal(ok.status, 200, ok.body);
  assert.deepEqual(JSON.parse(ok.body).lines, ["accepted: home", "declined: checkout — price overlaps"]);
  const done = await s.done;
  assert.deepEqual(done.decision, { accept: ["home"], decline: [{ screen: "checkout", note: "price overlaps" }] });
  assert.deepEqual(done.lines, ["accepted: home", "declined: checkout — price overlaps"]);
  assert.equal(seen.length, 1);
});

test("serveReview: a failed decide reports the error and keeps waiting", async (t) => {
  let n = 0;
  const { s, port, token, origin } = await start(async () => {
    if (n++ === 0) throw new Error("disk full");
    return ["accepted: home"];
  });
  t.after(() => s.close());
  const post = () => call(port, "/decide", { method: "POST", headers: { origin, "x-lookci-token": token, "content-type": "application/json" }, body: JSON.stringify({ accept: ["home"], decline: [] }) });
  const first = await post();
  assert.equal(first.status, 500);
  assert.match(JSON.parse(first.body).error, /disk full/);
  assert.equal((await post()).status, 200);
  assert.deepEqual((await s.done).lines, ["accepted: home"]);
});

test("serveReview: settles even when the browser drops the connection while the decision applies", async (t) => {
  let applied!: () => void;
  const gate = new Promise<void>((r) => (applied = r));
  const { s, port, token, origin } = await start(async () => { await gate; return ["accepted: home"]; });
  t.after(() => s.close());
  const req = request({ host: "127.0.0.1", port, path: "/decide", method: "POST", headers: { host: `127.0.0.1:${port}`, origin, "x-lookci-token": token, "content-type": "application/json" } });
  req.on("error", () => {});
  req.end(JSON.stringify({ accept: ["home"], decline: [] }));
  await new Promise((r) => setTimeout(r, 50));
  req.destroy();
  await new Promise((r) => setTimeout(r, 50));
  applied();
  const out = await Promise.race([s.done, new Promise((r) => setTimeout(() => r("hung"), 1000))]);
  assert.notEqual(out, "hung");
  assert.deepEqual((out as { lines: string[] }).lines, ["accepted: home"]);
});
