// Local `.lookci/` store (docs/05-spec.md §1.2) and run-vs-baseline compare.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { auditA11y, diffA11y, type A11yNode, type Frame } from "./a11y.ts";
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
  /** false until capture finishes; unfinished runs are never the default run. Absent = finished. */
  complete?: boolean;
  screens: Record<string, { stable: boolean }>;
  /** D25: runs of one matrix capture share this id (a run-id-shaped timestamp, so it sorts before its members) and its planned `batchSize`. */
  batch?: string;
  batchSize?: number;
};

/** "iPhone 17e", or "iPhone 17e · largeText" for a variant run: the header of a run in a batch (D25). */
export const runLabel = (r: Pick<RunMeta, "fingerprint">): string => r.fingerprint.device + (r.fingerprint.variant ? ` · ${r.fingerprint.variant}` : "");

/** The id format createRun makes (an ISO time with ":" and "." as "-"), so it sorts by time. */
export const newRunId = () => new Date().toISOString().replace(/[:.]/g, "-");

export type ScreenKind = "current" | "baseline" | "diff" | "a11y";
/** Swarm review region concerns (D21, skills/lookci-swarm). Verdicts are opaque agent text; lookci only stores them. */
export const CONCERNS = ["top", "bottom", "overflow", "pixel", "slop"] as const;
export type Concern = (typeof CONCERNS)[number];

const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._@-]*$/;
const SAFE_RUN = /^[A-Za-z0-9-]+$/;
const RUN_ID = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/;

function check(kind: "screen" | "run", value: string): string {
  if (typeof value !== "string" || !(kind === "screen" ? SAFE_KEY : SAFE_RUN).test(value)) throw new Error(`Invalid ${kind} name ${JSON.stringify(value)}`);
  return value;
}

const exists = (p: string) => readFile(p).then(() => true, () => false);
const readJson = async <T>(p: string): Promise<T> => JSON.parse(await readFile(p, "utf8")) as T;
/** Write run.json via rename, so a reader never sees it half-written. */
const writeMeta = async (dir: string, meta: RunMeta) => {
  await writeFile(join(dir, "run.json.tmp"), JSON.stringify(meta, null, 2));
  await rename(join(dir, "run.json.tmp"), join(dir, "run.json"));
};
const listDir = (p: string) => readdir(p).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)));

/** What `accept` would copy into and remove from a run's baselines. */
export type AcceptPlan = { meta: RunMeta; accepted: string[]; removed: string[] };

export function openStore(root = ".lookci") {
  const runDir = (runId: string) => join(root, "runs", check("run", runId));
  const baseDir = (fpId: string) => join(root, "baselines", check("run", fpId));

  /** The newest run, which must have finished: a gate never passes on an older run after a failed capture. */
  async function latestRunId(): Promise<string> {
    const id = (await listDir(join(root, "runs"))).filter((d) => RUN_ID.test(d)).sort().at(-1);
    if (id === undefined) throw new Error("No finished runs yet. Run `lookci capture` first.");
    const text = await readFile(join(runDir(id), "run.json"), "utf8").catch((e: NodeJS.ErrnoException) =>
      e.code === "ENOENT" ? undefined : Promise.reject(e),
    );
    // No run.json yet: createRun made the folder and is about to write it.
    let meta: RunMeta | undefined;
    try {
      meta = text === undefined ? undefined : (JSON.parse(text) as RunMeta);
    } catch {
      throw new Error(`The latest run (${id}) has a corrupt run.json. Capture again, or pass --run <id> to use an older run.`);
    }
    if (meta === undefined || meta.complete === false)
      throw new Error(`The latest capture (${id}) did not finish: it failed or is still running. Capture again, or pass --run <id> to use an older run.`);
    return id;
  }

  async function readRun(runId?: string): Promise<RunMeta> {
    const id = runId ?? (await latestRunId());
    const file = join(runDir(id), "run.json");
    if (!(await exists(file))) throw new Error(`Unknown run ${JSON.stringify(id)}`);
    // run.json is on disk and editable: a trust boundary. Every path is later built from these fields.
    const meta = await readJson<RunMeta>(file);
    const isObj = (v: unknown): v is object => typeof v === "object" && v !== null && !Array.isArray(v);
    if (!isObj(meta) || meta.runId !== id || !isObj(meta.screens) || !Object.values(meta.screens).every(isObj))
      throw new Error(`Corrupt run.json in run ${JSON.stringify(id)}`);
    check("run", meta.fingerprintId);
    if (meta.batch !== undefined) check("run", meta.batch);
    Object.keys(meta.screens).forEach((k) => check("screen", k));
    return meta;
  }

  /** A run whose capture finished: the only kind that can be compared, audited, annotated or accepted. */
  async function finishedRun(runId?: string): Promise<RunMeta> {
    const meta = await readRun(runId);
    if (meta.complete === false) throw new Error(`Run ${meta.runId} did not finish capturing; capture again.`);
    return meta;
  }

  /** D25: every run of the latest capture. A plain capture is one run. A matrix capture must have all its runs, finished: a gate never passes on part of a matrix. */
  async function latestBatch(): Promise<RunMeta[]> {
    const newest = await readRun(await latestRunId());
    const { batch, batchSize } = newest;
    if (batch === undefined) return [newest];
    const runs: RunMeta[] = [];
    for (const id of (await listDir(join(root, "runs"))).filter((d) => RUN_ID.test(d) && d >= batch).sort()) {
      const meta = await readRun(id);
      if (meta.batch === batch) runs.push(meta);
    }
    const bad = runs.find((r) => r.complete === false);
    if (bad) throw new Error(`Run ${bad.runId} (${runLabel(bad)}) of the latest capture did not finish. Capture again, or pass --run <id> to use one run.`);
    if (runs.length !== batchSize)
      throw new Error(`The latest capture planned ${batchSize} run(s) but only ${runs.length} were captured: a device failed. Capture again, or pass --run <id> to use one run.`);
    return runs;
  }

  const store = {
    root,
    readRun,
    finishedRun,
    latestBatch,

    /** The run `runId` names, else every run of the latest capture (D25). */
    async targetRuns(runId?: string): Promise<RunMeta[]> {
      return runId === undefined ? latestBatch() : [await finishedRun(runId)];
    },

    async createRun(opts: { fingerprint: Fingerprint; partial: boolean; batch?: { id: string; size: number } }): Promise<string> {
      await mkdir(join(root, "runs"), { recursive: true });
      // Timestamp ids sort chronologically; retry on a same-millisecond collision.
      for (;;) {
        const runId = newRunId();
        try {
          await mkdir(runDir(runId));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "EEXIST") continue;
          throw e;
        }
        const meta: RunMeta = {
          runId, createdAt: new Date().toISOString(), fingerprint: opts.fingerprint,
          fingerprintId: fingerprintId(opts.fingerprint), partial: opts.partial, complete: false, screens: {},
          ...(opts.batch && { batch: opts.batch.id, batchSize: opts.batch.size }),
        };
        await writeMeta(runDir(runId), meta);
        return runId;
      }
    },

    async finishRun(runId: string): Promise<void> {
      const meta = await readRun(runId);
      meta.complete = true;
      await writeMeta(runDir(runId), meta);
    },

    async writeScreen(runId: string, key: string, s: { png: Buffer; tree: A11yNode; stable: boolean }): Promise<void> {
      check("screen", key);
      const meta = await readRun(runId);
      await writeFile(join(runDir(runId), `${key}.png`), s.png);
      await writeFile(join(runDir(runId), `${key}.a11y.json`), JSON.stringify(s.tree, null, 2));
      meta.screens[key] = { stable: s.stable };
      await writeMeta(runDir(runId), meta);
    },

    async readScreen(runId: string | undefined, key: string, kind: ScreenKind): Promise<Buffer> {
      check("screen", key);
      const meta = await readRun(runId);
      const dir = kind === "baseline" ? baseDir(meta.fingerprintId) : runDir(meta.runId);
      // Diff images live in diffs/ so a screen named "foo.diff" can't collide with foo's diff.
      const file = { current: `${key}.png`, baseline: `${key}.png`, diff: join("diffs", `${key}.png`), a11y: `${key}.a11y.json` }[kind];
      return readFile(join(dir, file)).catch(() => {
        throw new Error(`No ${kind} image for screen "${key}" in run ${meta.runId}${kind === "diff" ? " (run `diff` first)" : ""}`);
      });
    },

    async baselineKeys(fpId: string): Promise<string[]> {
      return (await listDir(baseDir(fpId))).filter((f) => f.endsWith(".png")).map((f) => f.slice(0, -4)).filter((k) => SAFE_KEY.test(k)).sort();
    },

    async readBaseline(fpId: string, key: string): Promise<{ png: Buffer; tree: A11yNode }> {
      const dir = baseDir(fpId);
      check("screen", key);
      return { png: await readFile(join(dir, `${key}.png`)), tree: await readJson<A11yNode>(join(dir, `${key}.a11y.json`)) };
    },

    /**
     * Human-only (CLI). No MCP tool calls this (D11).
     * A full run without `keys` also removes baselines of screens the run no longer has;
     * a named key that is only in the baseline is removed.
     * A `dark` variant run has only dark screens, stored as `home`: there `home@dark` names the same screen, so one `--screen` list fits a whole batch.
     * Planning touches nothing, so a batch can plan every run before applying any (all or nothing).
     */
    async planAccept(runId?: string, keys?: string[]): Promise<AcceptPlan> {
      const meta = await finishedRun(runId);
      if (keys?.length === 0) throw new Error("No screens given; omit --screen to accept the whole run");
      const baseline = await store.baselineKeys(meta.fingerprintId);
      const inRun = (k: string) => Object.hasOwn(meta.screens, k);
      const named = (k: string) => (meta.fingerprint.variant === "dark" && k.endsWith("@dark") ? k.slice(0, -"@dark".length) : k);
      const chosen = keys ? keys.map((k) => named(check("screen", k))) : [...Object.keys(meta.screens), ...(meta.partial ? [] : baseline)];
      const unknown = chosen.filter((k) => !inRun(k) && !baseline.includes(k));
      if (unknown.length) throw new Error(`Run ${meta.runId} (${runLabel(meta)}) has no screen(s): ${unknown.join(", ")}`);
      return { meta, accepted: [...new Set(chosen.filter(inRun))].sort(), removed: [...new Set(chosen.filter((k) => !inRun(k)))].sort() };
    },

    async applyAccept({ meta, accepted, removed }: AcceptPlan): Promise<void> {
      const dest = baseDir(meta.fingerprintId);
      await mkdir(dest, { recursive: true });
      for (const k of accepted) {
        for (const ext of [".png", ".a11y.json"]) await copyFile(join(runDir(meta.runId), k + ext), join(dest, k + ext));
      }
      for (const k of removed) {
        for (const ext of [".png", ".a11y.json"]) await rm(join(dest, k + ext), { force: true });
      }
    },

    async accept(runId?: string, keys?: string[]): Promise<{ accepted: string[]; removed: string[] }> {
      const plan = await store.planAccept(runId, keys);
      await store.applyAccept(plan);
      return { accepted: plan.accepted, removed: plan.removed };
    },

    async writeIntent(runId: string | undefined, key: string, note: string): Promise<string> {
      const meta = await finishedRun(runId);
      if (!Object.hasOwn(meta.screens, check("screen", key))) throw new Error(`Run ${meta.runId} has no screen "${key}"`);
      const notes = await store.readIntent(meta.runId);
      notes[key] = note;
      await writeFile(join(runDir(meta.runId), "intent.json"), JSON.stringify(notes, null, 2));
      return meta.runId;
    },

    async readIntent(runId?: string): Promise<Record<string, string>> {
      const meta = await readRun(runId);
      return readJson<Record<string, string>>(join(runDir(meta.runId), "intent.json")).catch((e: NodeJS.ErrnoException) =>
        e.code === "ENOENT" ? {} : Promise.reject(new Error(`Run ${meta.runId} has an unreadable intent.json: ${e.message}`)),
      );
    },

    /** Hash of what a verdict judged: current PNG, a11y tree, baseline PNG ("none" when absent) and the masks the diff used. */
    // shortcut: hashes raw content, so a screen with a masked live region (clock, counter) never hits the cache; hash masked content when that matters.
    async verdictKey(runId: string | undefined, key: string, masks: readonly string[] = []): Promise<string> {
      const meta = await finishedRun(runId);
      if (!Object.hasOwn(meta.screens, check("screen", key))) throw new Error(`Run ${meta.runId} has no screen "${key}"`);
      const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
      const baseline = await readFile(join(baseDir(meta.fingerprintId), `${key}.png`)).then(sha, () => "none");
      const parts = [sha(await store.readScreen(meta.runId, key, "current")), sha(await store.readScreen(meta.runId, key, "a11y")), baseline, sha(JSON.stringify([...masks].sort()))];
      return sha(parts.join(":"));
    },

    async writeVerdict(runId: string | undefined, key: string, concern: Concern, note: string, masks: readonly string[] = []): Promise<void> {
      if (!CONCERNS.includes(concern)) throw new Error(`Unknown concern ${JSON.stringify(concern)}`);
      const dir = join(root, "verdicts", await store.verdictKey(runId, key, masks));
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${concern}.txt`), note);
    },

    /** Cached verdicts for this exact screen content; an unreadable screen has none. */
    async readVerdicts(runId: string | undefined, key: string, masks: readonly string[] = []): Promise<Partial<Record<Concern, string>>> {
      const hash = await store.verdictKey(runId, key, masks).catch(() => undefined);
      const out: Partial<Record<Concern, string>> = {};
      if (!hash) return out;
      for (const c of CONCERNS) {
        const note = await readFile(join(root, "verdicts", hash, `${c}.txt`), "utf8").catch(() => undefined);
        if (note !== undefined) out[c] = note;
      }
      return out;
    },

    /** `png` undefined removes a stale diff image (sizes differ, nothing to draw). */
    async writeDiffImage(runId: string, key: string, png: Buffer | undefined): Promise<void> {
      const file = join(runDir(runId), "diffs", `${check("screen", key)}.png`);
      if (!png) return rm(file, { force: true });
      await mkdir(join(runDir(runId), "diffs"), { recursive: true });
      await writeFile(file, png);
    },
  };
  return store;
}

export type Store = ReturnType<typeof openStore>;

/** Scale from screen points to image pixels. Some captures have an empty root frame. */
export function pixelScale(tree: A11yNode, imageWidth: number): number {
  let screenWidth = tree.frame.width;
  if (screenWidth <= 0) {
    const maxW = (n: A11yNode): number => Math.max(n.frame.width, ...(n.children?.map(maxW) ?? [0]));
    screenWidth = maxW(tree);
  }
  return screenWidth > 0 && imageWidth > 0 ? imageWidth / screenWidth : 1;
}

/** Frames (in image pixels) of masked accessibility ids. */
export function maskRects(tree: A11yNode, ids: Set<string>, imageWidth: number): Frame[] {
  if (ids.size === 0) return [];
  const scale = pixelScale(tree, imageWidth);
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

/** The tree without masked elements and everything inside them. */
export function stripMasked(n: A11yNode, ids: Set<string>): A11yNode {
  if (n.id && ids.has(n.id)) return { role: "other", frame: n.frame };
  const children = n.children?.filter((c) => !(c.id && ids.has(c.id))).map((c) => stripMasked(c, ids));
  return children ? { ...n, children } : n;
}

export const pngWidth = (png: Buffer) => png.readUInt32BE(16); // IHDR width

export async function compareRun(
  store: Store,
  opts: { runId?: string; masks?: string[]; tolerance?: number },
): Promise<{ run: RunMeta; results: ScreenResult[]; noBaselineFor?: string }> {
  const run = await store.finishedRun(opts.runId);
  const baseline = await store.baselineKeys(run.fingerprintId);
  const maskIds = new Set(opts.masks ?? []);
  const keys = [...new Set([...Object.keys(run.screens), ...(run.partial ? [] : baseline)])].sort();

  const results: ScreenResult[] = [];
  for (const screen of keys) {
    const captured = Object.hasOwn(run.screens, screen) ? run.screens[screen] : undefined;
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
    await store.writeDiffImage(run.runId, screen, pixels.diffPng);
    const changes = diffA11y(stripMasked(base.tree, maskIds), stripMasked(tree, maskIds));
    const changed = pixels.ratio > (opts.tolerance ?? 0) || changes.length > 0;
    results.push({ screen, status: changed ? "changed" : "unchanged", pixelRatio: pixels.ratio, ...(pixels.sizeMismatch && { sizeMismatch: true }), stable: captured.stable, changes });
  }
  return { run, results, ...(baseline.length ? {} : { noBaselineFor: run.fingerprintId }) };
}

export async function auditRun(store: Store, runId?: string) {
  const run = await store.finishedRun(runId);
  const screens = [];
  for (const screen of Object.keys(run.screens).sort()) {
    const tree = JSON.parse((await store.readScreen(run.runId, screen, "a11y")).toString("utf8")) as A11yNode;
    screens.push({ screen, findings: auditA11y(tree) });
  }
  return { run, screens };
}
