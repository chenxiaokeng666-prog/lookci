// Local `.lookci/` store (docs/05-spec.md §1.2) and run-vs-baseline compare.
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { auditA11y, diffA11y, type A11yChange, type A11yNode, type Frame } from "./a11y.ts";
import { fingerprintId, type Fingerprint } from "./fingerprint.ts";
import { diffPixels } from "./pixel.ts";
import type { ScreenResult } from "./report.ts";

export type RunMeta = {
  runId: string;
  createdAt: string;
  fingerprint: Fingerprint;
  fingerprintId: string;
  /** Captured a subset of screens (--screens / --affected): absent screens are not "missing". */
  partial: boolean;
  screens: Record<string, { stable: boolean }>;
};

export type ScreenKind = "current" | "baseline" | "diff" | "a11y";

const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._@-]*$/;
const SAFE_RUN = /^[A-Za-z0-9-]+$/;

function check(kind: "screen" | "run", value: string): string {
  if (!(kind === "screen" ? SAFE_KEY : SAFE_RUN).test(value)) throw new Error(`Invalid ${kind} name ${JSON.stringify(value)}`);
  return value;
}

const exists = (p: string) => readFile(p).then(() => true, () => false);
const readJson = async <T>(p: string): Promise<T> => JSON.parse(await readFile(p, "utf8")) as T;
const listDir = (p: string) => readdir(p).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)));

export function openStore(root = ".lookci") {
  const runDir = (runId: string) => join(root, "runs", check("run", runId));
  const baseDir = (fpId: string) => join(root, "baselines", check("run", fpId));

  async function latestRunId(): Promise<string> {
    const ids = (await listDir(join(root, "runs"))).filter((d) => SAFE_RUN.test(d)).sort();
    if (!ids.length) throw new Error("No runs yet. Run `lookci capture` first.");
    return ids.at(-1)!;
  }

  async function readRun(runId?: string): Promise<RunMeta> {
    const id = runId ?? (await latestRunId());
    const file = join(runDir(id), "run.json");
    if (!(await exists(file))) throw new Error(`Unknown run ${JSON.stringify(id)}`);
    return readJson<RunMeta>(file);
  }

  const store = {
    root,
    readRun,

    async createRun(opts: { fingerprint: Fingerprint; partial: boolean }): Promise<string> {
      await mkdir(join(root, "runs"), { recursive: true });
      // Timestamp ids sort chronologically; retry on a same-millisecond collision.
      for (;;) {
        const runId = new Date().toISOString().replace(/[:.]/g, "-");
        try {
          await mkdir(runDir(runId));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "EEXIST") continue;
          throw e;
        }
        const meta: RunMeta = {
          runId, createdAt: new Date().toISOString(), fingerprint: opts.fingerprint,
          fingerprintId: fingerprintId(opts.fingerprint), partial: opts.partial, screens: {},
        };
        await writeFile(join(runDir(runId), "run.json"), JSON.stringify(meta, null, 2));
        return runId;
      }
    },

    async writeScreen(runId: string, key: string, s: { png: Buffer; tree: A11yNode; stable: boolean }): Promise<void> {
      check("screen", key);
      const meta = await readRun(runId);
      await writeFile(join(runDir(runId), `${key}.png`), s.png);
      await writeFile(join(runDir(runId), `${key}.a11y.json`), JSON.stringify(s.tree, null, 2));
      meta.screens[key] = { stable: s.stable };
      await writeFile(join(runDir(runId), "run.json"), JSON.stringify(meta, null, 2));
    },

    async readScreen(runId: string | undefined, key: string, kind: ScreenKind): Promise<Buffer> {
      check("screen", key);
      const meta = await readRun(runId);
      const dir = kind === "baseline" ? baseDir(meta.fingerprintId) : runDir(meta.runId);
      const file = { current: `${key}.png`, baseline: `${key}.png`, diff: `${key}.diff.png`, a11y: `${key}.a11y.json` }[kind];
      return readFile(join(dir, file)).catch(() => {
        throw new Error(`No ${kind} image for screen "${key}" in run ${meta.runId}${kind === "diff" ? " (run `diff` first)" : ""}`);
      });
    },

    async baselineKeys(fpId: string): Promise<string[]> {
      return (await listDir(baseDir(fpId))).filter((f) => f.endsWith(".png")).map((f) => f.slice(0, -4)).sort();
    },

    async readBaseline(fpId: string, key: string): Promise<{ png: Buffer; tree: A11yNode }> {
      const dir = baseDir(fpId);
      return { png: await readFile(join(dir, `${key}.png`)), tree: await readJson<A11yNode>(join(dir, `${key}.a11y.json`)) };
    },

    /** Human-only (CLI). No MCP tool calls this (D11). */
    async accept(runId?: string, keys?: string[]): Promise<string[]> {
      const meta = await readRun(runId);
      const chosen = (keys ?? Object.keys(meta.screens)).map((k) => check("screen", k)).sort();
      const unknown = chosen.filter((k) => !(k in meta.screens));
      if (unknown.length) throw new Error(`Run ${meta.runId} has no screen(s): ${unknown.join(", ")}`);
      const dest = baseDir(meta.fingerprintId);
      await mkdir(dest, { recursive: true });
      for (const k of chosen) {
        for (const ext of [".png", ".a11y.json"]) await copyFile(join(runDir(meta.runId), k + ext), join(dest, k + ext));
      }
      return chosen;
    },

    async writeIntent(runId: string | undefined, key: string, note: string): Promise<string> {
      const meta = await readRun(runId);
      if (!(check("screen", key) in meta.screens)) throw new Error(`Run ${meta.runId} has no screen "${key}"`);
      const notes = await store.readIntent(meta.runId);
      notes[key] = note;
      await writeFile(join(runDir(meta.runId), "intent.json"), JSON.stringify(notes, null, 2));
      return meta.runId;
    },

    async readIntent(runId?: string): Promise<Record<string, string>> {
      const meta = await readRun(runId);
      return readJson<Record<string, string>>(join(runDir(meta.runId), "intent.json")).catch(() => ({}));
    },

    async writeDiffImage(runId: string, key: string, png: Buffer): Promise<void> {
      await writeFile(join(runDir(runId), `${check("screen", key)}.diff.png`), png);
    },
  };
  return store;
}

export type Store = ReturnType<typeof openStore>;

/** Frames (in image pixels) of masked accessibility ids. Scale = image width / root frame width in points. */
export function maskRects(tree: A11yNode, ids: Set<string>, imageWidth: number): Frame[] {
  const scale = tree.frame.width > 0 ? imageWidth / tree.frame.width : 1;
  const out: Frame[] = [];
  const walk = (n: A11yNode) => {
    if (n.id && ids.has(n.id)) {
      out.push({ x: n.frame.x * scale, y: n.frame.y * scale, width: n.frame.width * scale, height: n.frame.height * scale });
    }
    n.children?.forEach(walk);
  };
  walk(tree);
  return out;
}

export const pngWidth = (png: Buffer) => png.readUInt32BE(16); // IHDR width

export async function compareRun(
  store: Store,
  opts: { runId?: string; masks?: string[]; tolerance?: number },
): Promise<{ run: RunMeta; results: ScreenResult[]; noBaselineFor?: string }> {
  const run = await store.readRun(opts.runId);
  const baseline = await store.baselineKeys(run.fingerprintId);
  const maskIds = new Set(opts.masks ?? []);
  const keys = [...new Set([...Object.keys(run.screens), ...(run.partial ? [] : baseline)])].sort();

  const results: ScreenResult[] = [];
  for (const screen of keys) {
    const captured = run.screens[screen];
    if (!captured) {
      results.push({ screen, status: "missing", stable: true, changes: [] });
      continue;
    }
    if (!baseline.includes(screen)) {
      results.push({ screen, status: "new", stable: captured.stable, changes: [] });
      continue;
    }
    const base = await store.readBaseline(run.fingerprintId, screen);
    const png = await store.readScreen(run.runId, screen, "current");
    const tree = JSON.parse((await store.readScreen(run.runId, screen, "a11y")).toString("utf8")) as A11yNode;
    const masks = [...maskRects(base.tree, maskIds, pngWidth(base.png)), ...maskRects(tree, maskIds, pngWidth(png))];
    const pixels = diffPixels(base.png, png, { masks });
    if (pixels.diffPng) await store.writeDiffImage(run.runId, screen, pixels.diffPng);
    const masked = (c: A11yChange) =>
      [c.kind !== "added" && c.before.id, c.kind !== "removed" && c.after.id].some((id) => id && maskIds.has(id));
    const changes = diffA11y(base.tree, tree).filter((c) => !masked(c));
    const changed = pixels.ratio > (opts.tolerance ?? 0) || changes.length > 0;
    results.push({ screen, status: changed ? "changed" : "unchanged", pixelRatio: pixels.ratio, stable: captured.stable, changes });
  }
  return { run, results, ...(baseline.length ? {} : { noBaselineFor: run.fingerprintId }) };
}

export async function auditRun(store: Store, runId?: string) {
  const run = await store.readRun(runId);
  const screens = [];
  for (const screen of Object.keys(run.screens).sort()) {
    const tree = JSON.parse((await store.readScreen(run.runId, screen, "a11y")).toString("utf8")) as A11yNode;
    screens.push({ screen, findings: auditA11y(tree) });
  }
  return { run, screens };
}
