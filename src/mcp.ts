// MCP server (docs/05-spec.md §4). Six M1 tools; `pr_status` arrives with the portal (M2).
// There is no accept/approve tool, ever (D3, D11): baselines change only by a human.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Config } from "./config.ts";
import { formatAudit, formatDiff } from "./report.ts";
import { CHECKS, annotatedScreen, compareScreen, reviewRun, formatReview } from "./review.ts";
import { auditRun, compareRun, CONCERNS, type Store } from "./store.ts";

export type CaptureRequest = { screens?: string[]; affectedSince?: string; platform?: "ios" | "android" };
export type CaptureSummary = { runId: string; screens: { key: string; stable: boolean }[]; note?: string };

export type ServerDeps = {
  store: Store;
  getConfig: () => Promise<Config | undefined>;
  capture: (req: CaptureRequest) => Promise<CaptureSummary>;
};

type ToolResult = { content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[]; isError?: boolean };

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });

/** Tool failures are results the agent can read, not protocol errors. */
const guard = <A>(fn: (args: A) => Promise<ToolResult>) => async (args: A): Promise<ToolResult> => {
  try {
    return await fn(args);
  } catch (e) {
    return { ...text(e instanceof Error ? e.message : String(e)), isError: true };
  }
};

export async function diffText(store: Store, config: Config | undefined, runId?: string): Promise<{ text: string; changed: boolean }> {
  const r = await compareRun(store, { runId, masks: config?.determinism.masks, tolerance: config?.determinism.tolerance });
  return {
    text: `run ${r.run.runId}\n${formatDiff(r.results, r.noBaselineFor ? { noBaselineFor: r.noBaselineFor } : {})}`,
    changed: r.results.some((x) => x.status !== "unchanged"),
  };
}

export function captureText(s: CaptureSummary): string {
  const unstable = s.screens.filter((x) => !x.stable).map((x) => x.key);
  return [
    `run ${s.runId}: captured ${s.screens.length} screen(s)${s.screens.length ? `: ${s.screens.map((x) => x.key).join(", ")}` : ""}`,
    ...(unstable.length ? [`⚠ never settled: ${unstable.join(", ")}`] : []),
    ...(s.note ? [s.note] : []),
    "Next: call `diff`.",
  ].join("\n");
}

export function createServer(deps: ServerDeps): McpServer {
  const { store } = deps;
  const server = new McpServer({ name: "lookci", version: "0.1.0" });
  const runId = z.string().optional().describe("Run id; default is the latest run");

  server.registerTool(
    "capture",
    {
      description:
        "Capture app screens on the iOS simulator or Android emulator (runs the project's Maestro flows with deterministic settings). Call after changing UI, before `diff`. Prefer `affectedSince` (a git ref) or `screens` to keep it fast.",
      inputSchema: {
        screens: z.array(z.string()).optional().describe("Only these screen names"),
        affectedSince: z.string().optional().describe("Git ref; capture screens mapped to files changed since it (lookci.yml `affected`)"),
        platform: z.enum(["ios", "android"]).optional().describe("Default: the only platform in lookci.yml, else ios"),
      },
    },
    guard(async (args) => text(captureText(await deps.capture(args)))),
  );

  server.registerTool(
    "diff",
    {
      description:
        "Compare a run with the accepted baselines. Returns text: per screen unchanged / CHANGED (pixel % + semantic accessibility changes) / NEW / MISSING. Fix unintended changes; explain intended ones with `explain_intent`.",
      inputSchema: { runId },
    },
    guard(async (args) => text((await diffText(store, await deps.getConfig(), args.runId)).text)),
  );

  server.registerTool(
    "screen",
    {
      description:
        "Fetch one screen as a PNG (current, baseline, or the diff image) or its accessibility tree as JSON (a11y). `annotated` is the current PNG with each `review` finding boxed and numbered in the order `review` prints them, so you can show the human what you found. `compare` is baseline | arrow | current with findings on the baseline and green checks where they are fixed; needs an accepted baseline.",
      inputSchema: {
        screen: z.string(),
        kind: z.enum(["current", "baseline", "diff", "a11y", "annotated", "compare"]),
        runId,
      },
    },
    guard(async (args) => {
      const image = (png: Buffer): ToolResult => ({ content: [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }] });
      if (args.kind === "annotated" || args.kind === "compare") {
        const masks = (await deps.getConfig())?.determinism.masks;
        if (args.kind === "compare") return image(await compareScreen(store, args.runId, args.screen, masks));
        const r = await reviewRun(store, { runId: args.runId, masks, screens: [args.screen] });
        return image(await annotatedScreen(store, r.runId, args.screen, r.findings));
      }
      const data = await store.readScreen(args.runId, args.screen, args.kind);
      return args.kind === "a11y" ? text(data.toString("utf8")) : image(data);
    }),
  );

  server.registerTool(
    "audit",
    {
      description: "Deterministic accessibility audit of a run: missing labels, touch targets under 44×44 pt, truncated text.",
      inputSchema: { runId },
    },
    guard(async (args) => text(formatAudit((await auditRun(store, args.runId)).screens))),
  );

  server.registerTool(
    "review",
    {
      description:
        "Run deterministic checks on a run: a11y, copy (doubled text), layout (misaligned), pixel (changes vs baseline), insets (status bar / home indicator), clipped, overlap, contrast, emoji-icon, placeholder-copy, vague-error. One line per finding: screen, severity (error, warn, info, suggest), check, rect in pt, note naming the element. `suggest` is taste and never a failure. Fix them in code, then `capture` again. `screens` and `checks` narrow the review. `verdicts` stores a reviewer's verdict per screen and concern; it is listed as a `cached` line while that screen's PNG, tree and baseline stay the same.",
      inputSchema: {
        runId,
        screens: z.array(z.string()).optional().describe("Only these screens; default all in the run"),
        checks: z.array(z.enum(CHECKS)).optional().describe("Only these checks; default all"),
        verdicts: z.array(z.object({ screen: z.string(), concern: z.enum(CONCERNS), note: z.string().min(1).max(2000) })).optional()
          .describe("Save verdicts before reviewing; needs runId. Never accepts a change."),
      },
    },
    guard(async (args) => {
      if (args.verdicts?.length && !args.runId) throw new Error("Pass runId with verdicts, so they attach to the run that was judged");
      const config = await deps.getConfig();
      for (const v of args.verdicts ?? []) await store.writeVerdict(args.runId, v.screen, v.concern, v.note, config?.determinism.masks);
      const r = await reviewRun(store, { runId: args.runId, masks: config?.determinism.masks, allow: config?.style.allow, screens: args.screens, checks: args.checks });
      return text(formatReview(r.findings, r.skipped, r.partial, r));
    }),
  );

  server.registerTool(
    "explain_intent",
    {
      description:
        "Record why a screen changed on purpose. The note is shown to the human reviewer. This does NOT accept the change; only a human can.",
      inputSchema: { screen: z.string(), note: z.string().min(1).max(2000), runId },
    },
    guard(async (args) => {
      const id = await store.writeIntent(args.runId, args.screen, args.note);
      return text(`Noted for "${args.screen}" in run ${id}. A human reviews and accepts.`);
    }),
  );

  return server;
}
