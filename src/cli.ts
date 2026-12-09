#!/usr/bin/env node
// lookci CLI (docs/05-spec.md). `accept` is the only command that writes baselines, and it is for humans.
import { constants } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { capture } from "./capture.ts";
import { loadConfig, VARIANTS, type Config } from "./config.ts";
import { captureText, createServer, diffText, perRun } from "./mcp.ts";
import { formatAudit } from "./report.ts";
import { addAgentsSection } from "./agents-md.ts";
import { annotatedScreen, formatReview, reviewRun, type Check, type Finding } from "./review.ts";
import { auditRun, compareRun, openStore, runLabel, type Store } from "./store.ts";

const USAGE = `Usage: lookci <command> [options]

  init [--agents-md]                 write an example lookci.yml; --agents-md adds the lookci loop to AGENTS.md
  capture [--screens a,b] [--affected <git-ref>] [--platform ios|android] [--device <name>] [--variant default|largeText|dark]
                                     run flows on each configured device in turn, store screens
  diff [--run <id>] [--json]         compare with baselines (exit 1 on any change); no --run covers every run of the latest capture
  review [--run <id>] [--screens a,b] [--check a11y,copy,layout,pixel,insets,clipped,overlap,contrast,
                                emoji-icon,placeholder-copy,vague-error]
                                     print findings, write a local HTML review page
  audit [--run <id>] [--json]        accessibility audit (exit 1 on findings)
  accept [--run <id>] [--screen a,b] accept screens as the new baseline (humans only)
  mcp                                MCP server on stdio, for coding agents

Exit codes: 0 = success/no changes or findings; 1 = changes or findings; 2 = error.
`;

const str = { type: "string" } as const;
const OPTIONS = {
  init: { "agents-md": { type: "boolean" as const } },
  capture: { screens: str, affected: str, platform: str, device: str, variant: str },
  diff: { run: str, json: { type: "boolean" as const } },
  review: { run: str, screens: str, check: str },
  audit: { run: str, json: { type: "boolean" as const } },
  accept: { run: str, screen: str },
  mcp: {},
};

const EXAMPLE = new URL("../examples/lookci.yml", import.meta.url);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const ask = async (q: string) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^y(es)?$/i.test((await rl.question(q)).trim()); } finally { rl.close(); }
};
const optionalConfig = () =>
  loadConfig().catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? undefined : Promise.reject(e)));

async function review(store: Store, config: Config | undefined, runId: string | undefined, screens: string[] | undefined, findings: Finding[]): Promise<string> {
  const { run, results: all } = await compareRun(store, { runId, masks: config?.determinism.masks, tolerance: config?.determinism.tolerance });
  const results = screens?.length ? all.filter((r) => screens.includes(r.screen)) : all;
  const intent = await store.readIntent(run.runId);
  const dir = join(store.root, "runs", run.runId);
  const base = relative(dir, join(store.root, "baselines", run.fingerprintId));
  const img = (src: string, alt: string) => `<figure><img src="${esc(src)}" alt="${alt}"><figcaption>${alt}</figcaption></figure>`;
  await mkdir(join(dir, "annotated"), { recursive: true });
  const annotated = new Set<string>();
  for (const { screen, status } of results) {
    const mine = findings.filter((f) => f.screen === screen);
    if (status === "missing" || mine.length === 0) continue;
    // A damaged PNG or tree costs that screen its annotated image, not the whole page.
    await annotatedScreen(store, run.runId, screen, mine)
      .then((png) => writeFile(join(dir, "annotated", `${screen}.png`), png))
      .then(() => annotated.add(screen), () => {});
  }
  const sections = results.map((r) => {
    const imgs = [
      annotated.has(r.screen) && img(`annotated/${r.screen}.png`, "annotated"),
      r.status !== "new" && img(`${base}/${r.screen}.png`, "baseline"),
      r.status !== "missing" && img(`${r.screen}.png`, "current"),
      r.status === "changed" && r.pixelRatio && !r.sizeMismatch && img(`diffs/${r.screen}.png`, "diff"),
    ].filter(Boolean);
    const changes = r.changes.map((c) => {
      const el = c.kind === "added" ? c.after : c.before;
      return `<li>${c.kind} ${esc(el.role)} ${esc(el.label ?? "")}</li>`;
    });
    const pct = r.pixelRatio ? ` · ${(r.pixelRatio * 100).toFixed(2)}%` : "";
    const note = Object.hasOwn(intent, r.screen) ? intent[r.screen] : undefined;
    return `<section class="${r.status}"><h2>${esc(r.screen)} <small>${r.status}${pct}</small></h2>
${note ? `<p class="intent">Intent: ${esc(note)}</p>` : ""}${changes.length ? `<ul>${changes.join("")}</ul>` : ""}<div class="imgs">${imgs.join("")}</div></section>`;
  });
  const html = `<!doctype html><meta charset="utf-8"><title>lookci ${esc(run.runId)}</title>
<style>body{font:14px system-ui;margin:24px;background:#fff;color:#111}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}}
section{border-top:1px solid #8884;padding:12px 0}.unchanged{opacity:.6}.imgs{display:flex;gap:12px;flex-wrap:wrap}
img{max-width:260px;border:1px solid #8886}figure{margin:0}.intent{font-style:italic}small{font-weight:400;color:#888}
@media print{body{margin:0;background:#fff;color:#000}section{break-after:page;break-inside:avoid;border:0}.unchanged{opacity:1}img{max-width:30vw}}</style>
<h1>Run ${esc(run.runId)}</h1><p>Fingerprint ${esc(run.fingerprintId)}. Accept with <code>lookci accept --run ${esc(run.runId)}</code>.</p>
${sections.join("\n")}`;
  const file = join(dir, "review.html");
  await writeFile(file, html);
  return file;
}

async function main(argv: string[]): Promise<number | "serving"> {
  const [cmd, ...rest] = argv;
  if (!cmd || !Object.hasOwn(OPTIONS, cmd)) {
    process.stderr.write(USAGE);
    return !cmd || cmd === "help" || cmd === "--help" ? 0 : 2;
  }
  // Per-command options: a flag from another command (accept --screens) is an error, never ignored.
  const { values } = parseArgs({ args: rest, options: OPTIONS[cmd as keyof typeof OPTIONS] }) as {
    values: Partial<Record<"run" | "screens" | "screen" | "affected" | "check" | "platform" | "device" | "variant", string>> & { json?: boolean; "agents-md"?: boolean };
  };
  const list = (s?: string) => s?.split(",").map((x) => x.trim()).filter(Boolean);
  const store = openStore();

  switch (cmd) {
    case "init": {
      const agentsMd = values["agents-md"] === true;
      // With --agents-md an existing lookci.yml is fine: the flag also serves repos set up before it existed.
      const wrote = await copyFile(EXAMPLE, "lookci.yml", constants.COPYFILE_EXCL).then(() => true, (e: NodeJS.ErrnoException) => {
        if (e.code === "EEXIST" && agentsMd) return false;
        throw e.code === "EEXIST" ? new Error("lookci.yml already exists") : e;
      });
      if (wrote) console.log("Wrote lookci.yml. Edit app, flows and device, then run `lookci capture`.");
      // Never writes AGENTS.md unasked: the flag, or a yes at the prompt (terminals only).
      if (agentsMd || (process.stdin.isTTY && (await ask("Add a short lookci section to AGENTS.md so your agent runs the review loop? [y/N] ")))) {
        console.log(await addAgentsSection(process.cwd()));
      } else console.log("Tip: `lookci init --agents-md` adds the lookci loop to AGENTS.md.");
      return 0;
    }
    case "capture": {
      const screens = list(values.screens);
      if (values.platform !== undefined && values.platform !== "ios" && values.platform !== "android") throw new Error("--platform must be ios or android");
      const platform = values.platform as "ios" | "android" | undefined; // checked above
      if (values.variant !== undefined && values.variant !== "default" && !(VARIANTS as readonly string[]).includes(values.variant)) throw new Error(`--variant must be default, ${VARIANTS.join(" or ")}`);
      const req = {
        ...(screens && { screens }), ...(values.affected !== undefined && { affectedSince: values.affected }), ...(platform && { platform }),
        ...(values.device !== undefined && { device: values.device }), ...(values.variant !== undefined && { variant: values.variant }),
      };
      console.log(captureText(await capture({ config: await loadConfig(), store }, req)));
      return 0;
    }
    case "diff": {
      const config = await optionalConfig();
      if (values.json) {
        const runs = [];
        for (const meta of await store.targetRuns(values.run)) {
          const { run, results } = await compareRun(store, { runId: meta.runId, masks: config?.determinism.masks, tolerance: config?.determinism.tolerance });
          const screens = results.map(({ pixelRatio, ...result }) => ({
            ...result,
            ...(pixelRatio !== undefined && { pixelPercent: pixelRatio * 100 }),
          }));
          runs.push({ runId: run.runId, device: run.fingerprint.device, ...(run.fingerprint.variant && { variant: run.fingerprint.variant }), results: screens });
        }
        // One run keeps the flat shape; a matrix capture lists its runs (D25).
        console.log(JSON.stringify(runs.length === 1 ? { runId: runs[0]!.runId, results: runs[0]!.results } : { runs }));
        return runs.some((r) => r.results.some((result) => result.status !== "unchanged")) ? 1 : 0;
      }
      const r = await diffText(store, config, values.run);
      console.log(r.text);
      return r.changed ? 1 : 0;
    }
    case "review": {
      const config = await optionalConfig();
      const screens = list(values.screens);
      const checks = list(values.check);
      const files: string[] = [];
      console.log(await perRun(store, values.run, async (run) => {
        const r = await reviewRun(store, { runId: run.runId, masks: config?.determinism.masks, allow: config?.style.allow, screens, checks: checks as Check[] | undefined });
        files.push(await review(store, config, r.runId, screens, r.findings));
        return formatReview(r.findings, r.skipped, r.partial, r);
      }));
      for (const file of files) console.log(`Wrote ${file}`);
      return 0;
    }
    case "audit": {
      const audits = [];
      for (const meta of await store.targetRuns(values.run)) audits.push(await auditRun(store, meta.runId));
      if (values.json) console.log(JSON.stringify(audits.length === 1 ? { runId: audits[0]!.run.runId, screens: audits[0]!.screens } : { runs: audits.map(({ run, screens }) => ({ runId: run.runId, device: run.fingerprint.device, ...(run.fingerprint.variant && { variant: run.fingerprint.variant }), screens })) }));
      else console.log(audits.length === 1 ? formatAudit(audits[0]!.screens) : audits.map(({ run, screens }) => `## ${runLabel(run)} (run ${run.runId})\n${formatAudit(screens)}`).join("\n\n"));
      return audits.some((a) => a.screens.some((s) => s.findings.length)) ? 1 : 0;
    }
    case "accept": {
      // No --run on a matrix capture accepts every run of it, each into its own device's baselines (D25).
      // All or nothing: every run (and every --screen key against each) is checked before any baseline is touched.
      const runs = await store.targetRuns(values.run);
      const plans = [];
      for (const run of runs) plans.push(await store.planAccept(run.runId, list(values.screen)));
      for (const plan of plans) {
        await store.applyAccept(plan);
        const head = runs.length > 1 ? `${runLabel(plan.meta)}: ` : "";
        console.log(`${head}Accepted ${plan.accepted.length} screen(s): ${plan.accepted.join(", ")}`);
        if (plan.removed.length) console.log(`${head}Removed ${plan.removed.length} obsolete baseline(s): ${plan.removed.join(", ")}`);
      }
      return 0;
    }
    default: {
      const server = createServer({
        store,
        getConfig: optionalConfig,
        capture: async (req) => capture({ config: await loadConfig(), store }, req),
      });
      await server.connect(new StdioServerTransport());
      return "serving";
    }
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code !== "serving") process.exitCode = code;
  },
  (e: unknown) => {
    console.error(`lookci: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 2;
  },
);
