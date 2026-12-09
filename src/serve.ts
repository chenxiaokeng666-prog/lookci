// Local review server (D27): serves the review page on loopback and waits for one human decision.
// No MCP tool reaches this; the page's Accept/Decline buttons are the only way in.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type Decision = { accept: string[]; decline: { screen: string; note: string }[] };

const MAX_NOTE = 2000;
const MAX_BODY = 64 * 1024;

/** Validates a decision posted by the page; throws a readable error. */
export function parseDecision(body: unknown, screens: string[]): Decision {
  const shape = () => new Error("bad decision: expected { accept: string[], decline: { screen, note }[] }");
  if (!body || typeof body !== "object") throw shape();
  const { accept, decline } = body as { accept?: unknown; decline?: unknown };
  if (!Array.isArray(accept) || !Array.isArray(decline)) throw shape();
  const seen = new Set<string>();
  const check = (s: unknown): string => {
    if (typeof s !== "string") throw shape();
    if (!screens.includes(s)) throw new Error(`unknown screen: ${s}`);
    if (seen.has(s)) throw new Error(`screen decided more than once: ${s}`);
    seen.add(s);
    return s;
  };
  const out: Decision = { accept: accept.map(check), decline: [] };
  for (const d of decline) {
    if (!d || typeof d !== "object") throw shape();
    const { screen, note } = d as { screen?: unknown; note?: unknown };
    if (typeof note !== "string") throw shape();
    if (note.length > MAX_NOTE) throw new Error(`note longer than ${MAX_NOTE} characters`);
    // Notes reach the agent's terminal: no escapes, no line breaks.
    out.decline.push({ screen: check(screen), note: note.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim() });
  }
  if (seen.size === 0) throw new Error("nothing decided");
  return out;
}

export type ServeOptions = {
  dir: string;
  srcs: string[];
  screens: string[];
  page: (token: string) => string;
  decide: (d: Decision) => Promise<string[]>;
  port?: number;
};

export type Served = { url: string; done: Promise<{ decision: Decision; lines: string[] }>; close: () => void };

const CSP = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'";

export function serveReview(o: ServeOptions): Promise<Served> {
  const token = randomBytes(16).toString("hex");
  const files = new Map(o.srcs.map((src) => [new URL(src, "http://x/").pathname, join(o.dir, src)]));
  let port = 0;
  let busy = false;
  let finish!: (v: { decision: Decision; lines: string[] }) => void;
  const done = new Promise<{ decision: Decision; lines: string[] }>((r) => (finish = r));

  const send = (res: ServerResponse, status: number, body: string | Buffer, type = "text/plain; charset=utf-8") => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(body);
  };
  const json = (res: ServerResponse, status: number, v: unknown) => send(res, status, JSON.stringify(v), "application/json");

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    // DNS rebinding: a foreign page that resolves to 127.0.0.1 still sends its own Host.
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) return send(res, 403, "forbidden host");
    const path = new URL(req.url ?? "/", "http://x/").pathname;
    if (path === "/decide") {
      if (req.method !== "POST") return send(res, 405, "POST only");
      const origin = req.headers.origin;
      if (origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return send(res, 403, "forbidden origin");
      if (req.headers["x-lookci-token"] !== token) return send(res, 403, "bad token");
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        size += (c as Buffer).length;
        if (size <= MAX_BODY) chunks.push(c as Buffer);
      }
      if (size > MAX_BODY) return send(res, 413, "too large");
      let decision: Decision;
      try {
        decision = parseDecision(JSON.parse(Buffer.concat(chunks).toString("utf8")), o.screens);
      } catch (e) {
        return json(res, 400, { error: (e as Error).message });
      }
      if (busy) return json(res, 409, { error: "a decision is already being applied" });
      busy = true;
      let lines: string[];
      try {
        lines = await o.decide(decision);
      } catch (e) {
        busy = false;
        return json(res, 500, { error: (e as Error).message });
      }
      // The decision is on disk: settle once the answer is sent, or now if the browser already dropped the connection.
      const settle = () => { close(); finish({ decision, lines }); };
      if (!res.socket || res.socket.destroyed) settle();
      else res.on("close", settle);
      return json(res, 200, { lines });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "GET only");
    if (path === "/") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": CSP,
        "x-frame-options": "DENY",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      return res.end(o.page(token));
    }
    const file = files.get(path);
    if (!file) return send(res, 404, "not found");
    try {
      return send(res, 200, await readFile(file), "image/png");
    } catch {
      return send(res, 404, "not found");
    }
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!res.headersSent) send(res, 500, String(e));
    });
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    server.close();
    server.closeAllConnections();
  };

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port ?? 0, "127.0.0.1", () => {
      port = (server.address() as { port: number }).port;
      resolve({ url: `http://127.0.0.1:${port}/`, done, close });
    });
  });
}
