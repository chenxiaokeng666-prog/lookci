// The local review page (D26): one self-contained HTML file, inline CSS and JS, no server or CDN.
// Images stay relative files next to it. Pure: results in, a string out; the CLI writes it.
import type { A11yElement, Frame } from "./a11y.ts";
import { changeItems, type ScreenResult } from "./report.ts";

export type ViewerImage = {
  src: string;
  width: number;
  height: number;
  /** a11y points → image pixels. */
  scale: number;
  /** Determinism masks, image pixels. */
  masks?: Frame[];
};

export type ViewerScreen = {
  result: ScreenResult;
  baseline?: ViewerImage;
  /** `mask`: changed pixels red on transparent; `rows`: changed rows as [start, end) image pixels. */
  current?: ViewerImage & { mask?: string; rows?: [number, number][] };
  annotated?: string;
  intent?: string;
};

const ORDER = { changed: 0, new: 1, missing: 2, unchanged: 3 } as const;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const round = (n: number) => Math.round(n * 1000) / 1000;
const box = (f: Frame, img: ViewerImage) =>
  [f.x / img.width, f.y / img.height, f.width / img.width, f.height / img.height].map((n) => round(n * 100));
const frames = (img: ViewerImage | undefined, els: A11yElement[]) =>
  img ? els.map(({ frame: f }) => box({ x: f.x * img.scale, y: f.y * img.scale, width: f.width * img.scale, height: f.height * img.scale }, img)) : [];

/** Mirrored by `acceptLine` in the page script. */
export const acceptCommand = (runId: string, screens: string[]) =>
  `lookci accept --run ${runId}${screens.length ? ` --screen ${screens.join(",")}` : ""}`;

function toData(v: ViewerScreen) {
  const { result: r, baseline: b, current: c } = v;
  return {
    key: r.screen,
    status: r.status,
    pct: r.pixelRatio === undefined ? null : Math.round(r.pixelRatio * 1e6) / 1e4,
    sizeMismatch: Boolean(r.sizeMismatch),
    stable: r.stable,
    intent: v.intent ?? null,
    annotated: v.annotated ?? null,
    base: b ? { src: b.src, w: b.width, h: b.height, masks: (b.masks ?? []).map((f) => box(f, b)) } : null,
    cur: c
      ? {
          src: c.src, w: c.width, h: c.height,
          masks: (c.masks ?? []).map((f) => box(f, c)),
          mask: c.mask ?? null,
          bands: (c.rows ?? []).map(([y0, y1]) => [round((y0 / c.height) * 100), round(((y1 - y0) / c.height) * 100)]),
        }
      : null,
    changes: changeItems(r.changes).items.map((i) => ({ text: i.line, b: frames(b, i.before), a: frames(c, i.after) })),
  };
}

/** The `?` sheet; the page script's key handler must match (a test checks). A mode tag limits a row to the offline file or the served page. */
const SHORTCUTS: [string[], string, ("offline" | "served")?][] = [
  [["j", "↓"], "Next screen"],
  [["k", "↑"], "Previous screen"],
  [["s"], "Side by side ⇄ swipe"],
  [["←", "→"], "Move the swipe line"],
  [["0"], "Fit"],
  [["1"], "Actual size (1:1)"],
  [["+", "-"], "Zoom in, out"],
  [["f"], "Fullscreen"],
  [["x"], "Tick this screen for accept", "offline"],
  [["c"], "Copy the accept command", "offline"],
  [["a"], "Accept this screen", "served"],
  [["d"], "Decline this screen, with a note", "served"],
  [["?"], "Show or hide this sheet"],
];

/**
 * `narrowed`: the page shows a `--screens` slice, so the default accept line names those screens instead of the whole run.
 * `serve`: the page is served by `lookci review --serve` (D27): Accept and Decline buttons post to it instead of building a command.
 */
export function reviewPage(run: { runId: string; fingerprintId: string }, screens: ViewerScreen[], narrowed = false, serve?: { token: string }): string {
  const sorted = [...screens].sort(
    (a, b) => ORDER[a.result.status] - ORDER[b.result.status] || (a.result.screen < b.result.screen ? -1 : a.result.screen > b.result.screen ? 1 : 0),
  );
  const data = sorted.map(toData);
  const scope = narrowed ? sorted.map((s) => s.result.screen).sort() : [];
  // `<` escaped: a label containing `</script>` or `<!--` stays inside the data block.
  const json = JSON.stringify({ runId: run.runId, scope, screens: data, ...(serve ? { token: serve.token } : {}) }).replace(/</g, "\\u003c");
  const print = data.map((s) => {
    const fig = (src: string | null | undefined, cap: string) => (src ? `<figure><img src="${esc(src)}" alt="${cap}"><figcaption>${cap}</figcaption></figure>` : "");
    const pct = s.pct === null ? "" : ` · ${s.pct.toFixed(2)}%`;
    return `<section><h2>${esc(s.key)} <small>${s.status}${pct}</small></h2>${s.intent ? `<p class="intent">Intent: ${esc(s.intent)}</p>` : ""}${
      s.changes.length ? `<ul>${s.changes.map((c) => `<li>${esc(c.text)}</li>`).join("")}</ul>` : ""
    }<div class="imgs">${fig(s.annotated, "annotated")}${fig(s.base?.src, "baseline")}${fig(s.cur?.src, "current")}</div></section>`;
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>lookci review · ${esc(run.runId)}</title>
<script>try{const t=localStorage.getItem("lookci-theme");if(t)document.documentElement.dataset.theme=t}catch{}</script>
<style>${CSS}</style></head>
<body>
<header><span class="brand"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="10" height="18" rx="2.5" stroke="currentColor" stroke-width="1.7"/><rect x="11" y="3" width="10" height="18" rx="2.5" stroke="currentColor" stroke-width="1.7" stroke-opacity=".35"/><line x1="12" y1="1" x2="12" y2="23" stroke="var(--green)" stroke-width="1.8" stroke-linecap="round"/></svg>lookci</span><span class="crumb">review</span>
<span class="run mono" title="fingerprint ${esc(run.fingerprintId)}">${esc(run.runId)}</span><span class="grow"></span>
<button type="button" id="theme" class="round" aria-label="Switch to dark mode" title="Switch to dark mode"><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg></button>
<button type="button" id="help" class="round" aria-haspopup="dialog" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">?</button></header>
<dialog id="keys" aria-labelledby="keys-title"><h2 id="keys-title">Keyboard shortcuts</h2><dl>${SHORTCUTS.filter(([, , m]) => !m || m === (serve ? "served" : "offline")).map(
    ([keys, what]) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join(" ")}</dt><dd>${what}</dd>`,
  ).join("")}</dl><p class="muted">Ctrl or ⌘ + scroll zooms; drag pans. Both panes move together.</p>
<form method="dialog"><button class="ink">Close</button></form></dialog>
<main>
<nav aria-label="Screens"><p id="counts"></p><ol id="screens"></ol>
${
  serve
    ? `<div class="accept served"><p class="head"><strong>Decide</strong><span class="chip amber">humans only</span></p><p id="summary"></p><p id="sendmsg" role="alert"></p><button id="send" class="ink" type="button">Send to agent</button></div>`
    : `<div class="accept"><p class="head"><strong>Accept</strong><span class="chip amber">humans only</span></p><p>Run it in a terminal. Tick screens to narrow it.</p>
<div class="term"><div class="term-bar">terminal</div><code id="accept">${esc(acceptCommand(run.runId, scope))}</code></div><button id="copy" class="ink" type="button">Copy command</button></div>`
}</nav>
<section id="stage" aria-label="Images">
<div class="toolbar"><h1 id="title"></h1><span id="meta" class="muted"></span><span class="grow"></span>
${serve ? `<span class="decide" role="group" aria-label="Decision for this screen"><button type="button" id="yes" aria-pressed="false" title="Accept (a)">Accept</button><button type="button" id="no" aria-pressed="false" title="Decline (d)">Decline</button></span>` : ""}
<span class="seg" role="group" aria-label="View"><button type="button" data-mode="side" aria-pressed="true">Side by side</button><button type="button" data-mode="swipe" aria-pressed="false">Swipe</button></span>
<span class="tools" role="group" aria-label="Zoom"><button type="button" id="zout" aria-label="Zoom out">−</button><output id="zoom">Fit</output><button type="button" id="zin" aria-label="Zoom in">+</button>
<button type="button" id="fit">Fit</button><button type="button" id="one">1:1</button><button type="button" id="full" aria-label="Fullscreen" title="Fullscreen (f)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></span></div>
${serve ? `<div id="notebox" hidden><textarea id="note" maxlength="2000" rows="2" aria-label="Why decline? The agent reads this note." placeholder="Why decline? The agent reads this note."></textarea></div>` : ""}
<div id="panes">
<figure class="pane" id="pb"><figcaption>Baseline</figcaption><div class="scroll" tabindex="-1"><div class="canvas"></div></div></figure>
<div id="gutter" title="Changed rows: click to jump"></div>
<figure class="pane" id="pc"><figcaption id="pccap">Changes</figcaption><div class="scroll" tabindex="-1"><div class="canvas"></div></div></figure>
</div>
<input id="swipe" type="range" min="0" max="100" value="50" aria-label="Swipe: baseline on the left, current on the right" hidden>
</section>
<aside aria-label="Details"><h2>Changes <span id="nchanges" class="count"></span></h2><p id="intent"></p><ul id="changes"></ul><p id="masknote" class="muted"></p><p><a id="annotated" hidden>Findings, annotated ↗</a></p></aside>
</main>
<div id="print">${print.join("\n")}</div>
<script type="application/json" id="lookci-data">${json}</script>
<script>${JS}</script>
</body></html>
`;
}

const DARK = `--bg:#0b0b0c;--surface:#161618;--surface-subtle:#1b1b1e;--well:#18181b;--fg:#ededed;--fg-muted:#a3a3a3;--fg-subtle:#8a8a8a;--border:rgba(255,255,255,.08);--border-strong:rgba(255,255,255,.15);--ring:#ededed;
--ink:#ededed;--ink-hover:#fff;--ink-fg:#0b0b0c;--ink-inset:rgba(255,255,255,.6);--code-bg:#0e0e10;--red:#f87171;--green:#22c55e;--amber:#fbbf24;--blue:#60a5fa;--blue-bg:rgba(96,165,250,.14);--mask:#c084fc;--mask-bg:rgba(192,132,252,.16);--idle:#5c5c60;
--shadow-sm:0 1px 2px rgba(0,0,0,.4);--shadow-stage:0 1px 2px rgba(0,0,0,.4),0 14px 36px -14px rgba(0,0,0,.65)`;

const CSS = `:root{color-scheme:light dark;--bg:#fcfcfb;--surface:#fff;--surface-subtle:#f1f1f0;--well:#efefee;--fg:#111111;--fg-muted:#4f4f4f;--fg-subtle:#686868;--border:rgba(17,17,17,.08);--border-strong:rgba(17,17,17,.15);--ring:#111;
--ink:#111;--ink-hover:#2a2a2a;--ink-fg:#fafafa;--ink-inset:rgba(255,255,255,.14);--code-bg:#111113;--code-fg:#ececec;--code-muted:#9a9a9a;
--red:#dc2626;--green:#16a34a;--amber:#b45309;--amber-bg:rgba(217,119,6,.1);--amber-border:rgba(217,119,6,.24);--blue:#2563eb;--blue-bg:rgba(37,99,235,.1);--mask:#7c3aed;--mask-bg:rgba(124,58,237,.14);--idle:#a8a8a6;
--shadow-sm:0 1px 2px rgba(17,17,17,.06);--shadow-stage:0 1px 2px rgba(17,17,17,.04),0 12px 32px -12px rgba(17,17,17,.09);--ease:cubic-bezier(.22,1,.36,1);
--sans:"Inter Variable","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;--mono:"JetBrains Mono Variable","JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}
:root[data-theme=dark]{${DARK}}html[data-theme=light]{color-scheme:light}html[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;height:100%}
html{font-feature-settings:"cv11","ss01";-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{font:13px/1.5 var(--sans);background:var(--bg);color:var(--fg);display:flex;flex-direction:column;overflow:hidden}
::selection{background:var(--fg);color:var(--bg)}.term ::selection{background:var(--code-fg);color:var(--code-bg)}
.muted{color:var(--fg-subtle)}.mono{font-family:var(--mono)}.grow{flex:1}
a{color:var(--fg);text-underline-offset:3px;text-decoration-color:var(--border-strong)}a:hover{text-decoration-color:currentColor}
:focus-visible{outline:2px solid var(--ring);outline-offset:2px;border-radius:6px}
button{font:500 12.5px/1 var(--sans);color:var(--fg);background:var(--surface);border:1px solid var(--border-strong);border-radius:.5rem;min-height:28px;padding:0 10px;cursor:pointer;box-shadow:var(--shadow-sm);transition:background-color 160ms,border-color 160ms,transform 160ms var(--ease)}
button:hover{border-color:color-mix(in srgb,var(--fg) 35%,transparent)}button:active{transform:scale(.97)}
.ink{background:var(--ink);color:var(--ink-fg);border-color:transparent;font-weight:550;box-shadow:inset 0 1px 0 var(--ink-inset),0 1px 2px rgba(0,0,0,.18),0 4px 12px -4px rgba(0,0,0,.25)}.ink:hover{background:var(--ink-hover);border-color:transparent}
kbd{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;font:500 11px/1 var(--mono);color:var(--fg);background:var(--surface-subtle);border:1px solid var(--border-strong);border-bottom-width:2px;border-radius:6px}
header{display:flex;gap:10px;align-items:center;height:52px;padding:0 16px;border-bottom:1px solid var(--border);background:var(--bg)}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:15px;letter-spacing:-.03em}.brand svg{width:20px;height:20px}
.crumb{color:var(--fg-subtle);font-size:13.5px}.crumb::before{content:"/";margin-right:10px;color:var(--border-strong)}
.run{font-size:11.5px;color:var(--fg-muted);padding:3px 8px;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface)}
.round{width:30px;min-height:30px;padding:0;border-radius:50%;font-weight:600;box-shadow:none}
#theme svg{width:15px;height:15px;vertical-align:middle}#theme .sun,#theme[data-dark=true] .moon{display:none}#theme[data-dark=true] .sun{display:inline}
.decide{display:inline-flex;gap:6px}#yes[aria-pressed=true]{background:var(--green);color:var(--ink-fg);border-color:transparent}#no[aria-pressed=true]{background:var(--red);color:var(--ink-fg);border-color:transparent}
#notebox{padding:0 16px 10px}#note{display:block;width:100%;font:13px/1.5 var(--sans);color:var(--fg);background:var(--surface);border:1px solid var(--border-strong);border-radius:.5rem;padding:8px 10px;resize:vertical}
.mark{flex:none;width:14px;text-align:center;font-weight:700}.mark.accept{color:var(--green)}.mark.decline{color:var(--red)}
#sendmsg{color:var(--red)}#sendmsg:empty{display:none}#send{width:100%;min-height:32px}.lines{margin:0;padding:0;list-style:none;font:12px/1.6 var(--mono);color:var(--fg-muted);overflow-wrap:anywhere}
main{flex:1;min-height:0;display:grid;grid-template-columns:248px minmax(0,1fr) 288px}
nav,aside{min-height:0;overflow:auto}
nav{display:flex;flex-direction:column;border-right:1px solid var(--border)}
#counts{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0;padding:14px 16px 2px}
.c{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px;color:var(--fg-muted);font-variant-numeric:tabular-nums}
.dot{flex:none;display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--idle)}
.dot.changed{background:var(--red)}.dot.new{background:var(--green)}.dot.missing{background:var(--amber)}
#screens{list-style:none;margin:0;padding:0 8px 12px;flex:1}
#screens .group{display:flex;justify-content:space-between;padding:14px 8px 4px;font-size:12px;font-weight:500;color:var(--fg-subtle)}
#screens .group span{font-variant-numeric:tabular-nums}
#screens li:not(.group){display:flex;align-items:center;gap:9px;padding:1px 8px;border-radius:.5rem;transition:background-color 160ms}
#screens li:not(.group):hover{background:var(--surface-subtle)}
#screens li[aria-current]{background:var(--well);box-shadow:inset 0 0 0 1px var(--border)}
#screens a{flex:1;min-width:0;display:flex;align-items:center;gap:9px;color:var(--fg-muted);text-decoration:none;padding:5px 0}
#screens .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#screens li[aria-current] a{color:var(--fg)}#screens li[aria-current] .name{font-weight:550}
.pct{font-variant-numeric:tabular-nums;color:var(--fg-subtle);font-size:12px}
input[type=checkbox]{margin:0;width:14px;height:14px;accent-color:var(--ink)}
.accept{border-top:1px solid var(--border);padding:14px}
.accept p{margin:0 0 10px;font-size:12px;color:var(--fg-subtle)}.accept .head{display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:13px;color:var(--fg)}
.chip{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:500;border:1px solid var(--border-strong);color:var(--fg-muted)}
.chip.amber{color:var(--amber);background:var(--amber-bg);border-color:var(--amber-border)}
.term{background:var(--code-bg);border-radius:.625rem;margin-bottom:8px;box-shadow:0 0 0 1px var(--border)}
.term-bar{padding:7px 12px 0;font:11px var(--mono);color:var(--code-muted)}
#accept{display:block;font:12px/1.6 var(--mono);color:var(--code-fg);padding:4px 12px 10px;overflow-wrap:anywhere;user-select:all}
#accept::before{content:"$ ";color:var(--code-muted)}
#copy{width:100%;min-height:32px}
.seg{display:inline-flex;gap:2px;padding:3px;border-radius:.75rem;background:var(--well);border:1px solid var(--border)}
.seg button{min-height:26px;padding:0 12px;border:0;border-radius:.5rem;background:none;box-shadow:none;color:var(--fg-muted)}
.seg button:hover{color:var(--fg)}.seg button[aria-pressed=true]{background:var(--surface);color:var(--fg);box-shadow:0 1px 2px rgba(0,0,0,.08),0 0 0 1px var(--border)}
.tools{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:.75rem;border:1px solid var(--border)}
.tools button{min-height:26px;min-width:28px;padding:0 8px;border:0;background:none;box-shadow:none;color:var(--fg-muted)}.tools button:hover{color:var(--fg);background:var(--surface-subtle)}
.tools svg{width:14px;height:14px;vertical-align:middle}
output{min-width:64px;text-align:center;font-size:12px;font-variant-numeric:tabular-nums;color:var(--fg-muted)}
#stage{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--bg)}
.toolbar{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:12px 16px}
.toolbar h1{font-size:16px;font-weight:600;letter-spacing:-.025em;margin:0}#meta{font-size:12.5px}
#panes{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 8px minmax(0,1fr);gap:12px;padding:0 16px 16px}
#panes.swipe{grid-template-columns:minmax(0,1fr)}#panes.swipe #pb,#panes.swipe #gutter{display:none}
.pane{margin:0;display:flex;flex-direction:column;min-width:0;min-height:0}
figcaption{display:flex;align-items:center;height:26px;font-size:12px;font-weight:500;color:var(--fg-muted)}
.scroll{flex:1;min-height:0;display:flex;overflow:auto;border:1px solid var(--border);border-radius:.75rem;cursor:grab;touch-action:none;
background:radial-gradient(circle at 1px 1px,var(--border-strong) 1px,transparent 0) 0 0/16px 16px,var(--well)}
.scroll:active{cursor:grabbing}
.canvas{position:relative;flex:none;margin:auto;background:#fff;border-radius:6px;box-shadow:0 0 0 1px var(--border-strong),var(--shadow-stage)}.canvas:not([data-w]){background:none;box-shadow:none}
.canvas img{position:absolute;inset:0;width:100%;height:100%;display:block;border-radius:inherit;user-select:none;-webkit-user-drag:none}
.canvas img.dim{opacity:.28}.canvas img.mask{filter:drop-shadow(0 0 1px var(--red)) drop-shadow(0 0 1px var(--red))}
.canvas .divider{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.35);cursor:ew-resize;touch-action:none;z-index:2}
.canvas .divider::before{content:"";position:absolute;top:0;bottom:0;left:-17px;width:36px}
.grip{position:absolute;top:50%;left:50%;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.3),0 2px 8px rgba(0,0,0,.25);
background-image:linear-gradient(#555,#555),linear-gradient(#555,#555);background-size:1.5px 10px;background-position:11px 50%,17px 50%;background-repeat:no-repeat}
.empty{margin:auto;max-width:28ch;padding:24px;color:var(--fg-subtle);text-align:center}
.hatch{position:absolute;background:repeating-linear-gradient(45deg,var(--mask-bg) 0 3px,transparent 3px 7px);outline:1px dashed var(--mask)}
.hl>div{position:absolute;outline:2px solid var(--blue);background:var(--blue-bg);border-radius:3px}
#gutter{position:relative;margin-top:26px;background:var(--well);border-radius:999px}
.band{position:absolute;left:0;right:0;min-height:3px;padding:0;border:0;border-radius:999px;background:var(--red);box-shadow:none}.band:hover{filter:brightness(1.15)}.band:active{transform:none}
#swipe{margin:0 16px 14px;accent-color:var(--ink)}
aside{border-left:1px solid var(--border);padding:8px 16px 16px}aside h2{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;letter-spacing:-.01em;margin:10px 0 10px}
.count{font:500 11px/18px var(--sans);font-variant-numeric:tabular-nums;padding:0 7px;border-radius:999px;border:1px solid var(--border-strong);color:var(--fg-muted)}.count:empty{display:none}
#intent{margin:0 0 10px;padding:8px 10px;border-radius:.5rem;background:var(--surface-subtle);color:var(--fg-muted);font-size:12.5px}#intent:empty{display:none}
#changes{list-style:none;margin:0;padding:0;display:grid;gap:1px;font:12px/1.55 var(--mono)}
#changes li{display:grid;grid-template-columns:16px minmax(0,1fr);padding:5px 8px;border-radius:.5rem;cursor:pointer;overflow-wrap:anywhere;color:var(--fg-muted);transition:background-color 160ms}
#changes li:hover,#changes li:focus{background:var(--surface-subtle);color:var(--fg);outline:none}#changes li:focus-visible{box-shadow:inset 0 0 0 2px var(--ring)}
.sig{font-weight:600;color:var(--fg-subtle)}.add .sig{color:var(--green)}.del .sig{color:var(--red)}.mod .sig{color:var(--amber)}.move .sig{color:var(--blue)}
#changes .none{display:block;cursor:default;font:12.5px/1.5 var(--sans);color:var(--fg-subtle);padding:0}#changes .none:hover{background:none}
#masknote{font-size:12px}#masknote:not(:empty)::before{content:"";display:inline-block;width:10px;height:10px;margin-right:6px;vertical-align:-1px;border-radius:2px;outline:1px dashed var(--mask);background:repeating-linear-gradient(45deg,var(--mask-bg) 0 2px,transparent 2px 4px)}
#keys{border:1px solid var(--border);border-radius:.875rem;padding:20px;background:var(--surface);color:var(--fg);box-shadow:var(--shadow-stage);width:min(400px,calc(100vw - 32px))}
#keys::backdrop{background:rgba(10,10,10,.32)}#keys h2{margin:0 0 14px;font-size:15px;font-weight:600;letter-spacing:-.02em}
#keys dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0 0 14px;align-items:center}#keys dt{display:flex;gap:4px;white-space:nowrap}#keys dd{margin:0;color:var(--fg-muted)}
#keys p{font-size:12px;margin:0 0 14px}#keys form{text-align:right}
#stage:fullscreen{background:var(--bg)}
@media (max-width:900px){body{overflow:auto;height:auto}main{grid-template-columns:minmax(0,1fr)}nav{max-height:38vh;border-right:0;border-bottom:1px solid var(--border)}
#panes{flex:none;grid-template-columns:minmax(0,1fr)}#gutter{display:none}.pane{height:70vh}.scroll{touch-action:auto}
aside{border-left:0;border-top:1px solid var(--border)}.crumb{display:none}#note{font-size:16px}
.served{position:fixed;left:0;right:0;bottom:0;z-index:5;display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 12px;background:var(--bg);box-shadow:0 -8px 24px -12px rgba(0,0,0,.25)}
.served .head{display:none}.served p{margin:0}.served #sendmsg,.served .lines{grid-column:1/-1}#send{width:auto}body:has(.served){padding-bottom:84px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
#print{display:none}
@media print{header,main,#keys{display:none}body{display:block;height:auto;overflow:visible;background:#fff;color:#000}#print{display:block}section{break-after:page;break-inside:avoid}.imgs{display:flex;gap:12px}#print img{max-width:30vw;border:1px solid #ccc}figure{margin:0}}`;

// The page script renders data with textContent and attributes only (labels come from the app under test).
const JS = String.raw`(() => {
const D = JSON.parse(document.getElementById("lookci-data").textContent);
const $ = (s) => document.querySelector(s);
const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
};
const rect = (r, cls) => el("div", { class: cls, style: "left:" + r[0] + "%;top:" + r[1] + "%;width:" + r[2] + "%;height:" + r[3] + "%" });
const pctText = (p) => (p === null ? "" : p > 0 && p < 0.01 ? "<0.01%" : p.toFixed(2) + "%");
const scrolls = [...document.querySelectorAll(".scroll")];
const picked = new Set();
const served = Boolean(D.token), decided = new Map(); // served: key -> { v: "accept" | "decline", note }
let idx = 0, zoom = 0, mode = "side", dragged = false, sent = false; // zoom 0 = fit
const narrow = matchMedia("(max-width:900px)");

const acceptLine = () => {
  const keys = picked.size ? D.screens.filter((s) => picked.has(s.key)).map((s) => s.key) : D.scope;
  return "lookci accept --run " + D.runId + (keys.length ? " --screen " + keys.join(",") : "");
};
const tick = (key, on) => { on ? picked.add(key) : picked.delete(key); $("#accept").textContent = acceptLine(); renderList(); };

function decide(v) {
  const s = D.screens[idx];
  if (!s || sent) return;
  const d = decided.get(s.key);
  if (d && d.v === v) decided.delete(s.key);
  else decided.set(s.key, { v, note: d ? d.note : "" });
  $("#sendmsg").textContent = "";
  renderList();
  syncDecision();
  if (v === "decline" && decided.has(s.key)) $("#note").focus();
}
function syncDecision() {
  if (!served) return;
  const s = D.screens[idx], d = s && decided.get(s.key);
  $("#yes").setAttribute("aria-pressed", String(Boolean(d && d.v === "accept")));
  $("#no").setAttribute("aria-pressed", String(Boolean(d && d.v === "decline")));
  $("#notebox").hidden = !(d && d.v === "decline");
  $("#note").value = d && d.v === "decline" ? d.note : "";
  if (sent) return;
  const n = (v) => [...decided.values()].filter((x) => x.v === v).length;
  $("#summary").textContent = n("accept") + " accepted, " + n("decline") + " declined, " + (D.screens.length - decided.size) + " left as they are";
}
async function send() {
  const msg = $("#sendmsg");
  if (!decided.size) { msg.textContent = "Accept or decline at least one screen first."; return; }
  const body = { accept: [], decline: [] };
  for (const [screen, d] of decided) d.v === "accept" ? body.accept.push(screen) : body.decline.push({ screen, note: d.note });
  $("#send").disabled = true;
  msg.textContent = "";
  try {
    const r = await fetch("/decide", { method: "POST", headers: { "content-type": "application/json", "x-lookci-token": D.token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "lookci answered " + r.status);
    sent = true;
    for (const b of [$("#yes"), $("#no"), $("#note")]) b.disabled = true;
    $(".served").replaceChildren(el("p", {}, el("strong", {}, "Sent to the agent")), el("p", {}, "You can close this tab."), el("ul", { class: "lines" }, ...(j.lines || []).map((l) => el("li", {}, l))));
  } catch (e) {
    msg.textContent = e instanceof TypeError ? "Could not reach lookci. Is the review command still running?" : e.message;
    $("#send").disabled = false;
  }
}

const count = (st) => D.screens.filter((s) => s.status === st).length;
const STATUSES = ["changed", "new", "missing", "unchanged"];
$("#counts").replaceChildren(...STATUSES.filter(count).map((st) => el("span", { class: "c " + st }, el("i", { class: "dot " + st }), count(st) + " " + st)));
function renderList() {
  // Screens arrive sorted by status, so a header starts each status group.
  $("#screens").replaceChildren(...D.screens.flatMap((s, i) => {
    const d = decided.get(s.key);
    const cb = served
      ? el("span", { class: "mark " + (d ? d.v : ""), "aria-label": d ? (d.v === "accept" ? "Accepted" : "Declined") : null }, d ? (d.v === "accept" ? "✓" : "✕") : "")
      : el("input", { type: "checkbox", checked: picked.has(s.key), "aria-label": "Include " + s.key + " in the accept command" });
    if (!served) cb.addEventListener("change", () => tick(s.key, cb.checked));
    const a = el("a", { href: "#" + encodeURIComponent(s.key), title: s.key + " · " + s.status }, el("i", { class: "dot " + s.status }), el("span", { class: "name" }, s.key), el("span", { class: "pct" }, s.status === "unchanged" ? "" : pctText(s.pct)));
    const row = el("li", { "aria-current": i === idx ? "page" : null }, cb, a);
    return i && D.screens[i - 1].status === s.status ? [row] : [el("li", { class: "group" }, s.status[0].toUpperCase() + s.status.slice(1), el("span", {}, String(count(s.status)))), row];
  }));
}

const canvasOf = (id) => $("#" + id + " .canvas");
const mainScroll = () => scrolls.slice().reverse().find((sc) => sc.offsetParent && sc.firstChild.dataset.w);
function fitZoom() {
  const s = D.screens[idx], sc = mainScroll();
  if (!s || !sc) return 1;
  const imgs = [s.cur, s.base].filter(Boolean);
  const w = Math.max(...imgs.map((i) => i.w)), h = Math.max(...imgs.map((i) => i.h));
  // Narrow: panes stack, so a tall capture fits the width and scrolls down instead of shrinking to a sliver.
  const fw = (sc.clientWidth - 16) / w;
  return Math.max(0.01, narrow.matches ? Math.min(1, fw) : Math.min(fw, (sc.clientHeight - 16) / h));
}
function applyZoom() {
  const z = zoom || fitZoom();
  for (const c of document.querySelectorAll(".canvas")) if (c.dataset.w) { c.style.width = c.dataset.w * z + "px"; c.style.height = c.dataset.h * z + "px"; }
  $("#zoom").textContent = (zoom ? "" : "Fit ") + Math.round(z * 100) + "%";
}
function setZoom(z) {
  const sc = mainScroll();
  const cx = sc ? (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth : 0.5, cy = sc ? (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight : 0;
  zoom = z ? Math.min(8, Math.max(0.02, z)) : 0;
  applyZoom();
  if (sc) { sc.scrollLeft = cx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = cy * sc.scrollHeight - sc.clientHeight / 2; }
}
const zoomBy = (f) => setZoom((zoom || fitZoom()) * f);
function scrollToPct(y) {
  if (!zoom) setZoom(fitZoom() * 2.5);
  const sc = mainScroll();
  if (sc) sc.scrollTop = (sc.firstChild.offsetHeight * y) / 100 - sc.clientHeight / 2;
}

function fill(id, img, empty, layers) {
  const c = canvasOf(id);
  c.replaceChildren();
  delete c.dataset.w;
  c.removeAttribute("style");
  if (!img) return c.append(el("p", { class: "empty" }, empty));
  c.dataset.w = img.w; c.dataset.h = img.h;
  c.append(...layers, ...img.masks.map((m) => rect(m, "hatch")), el("div", { class: "hl" }));
}
function show() {
  const s = D.screens[idx];
  renderList();
  const row = $("#screens [aria-current]");
  if (row && !narrow.matches) row.scrollIntoView({ block: "nearest" }); // on narrow it would scroll the whole page
  if (!s) { $("#title").textContent = "No screens in this run"; return; }
  // A missing or resized screen has nothing to swipe against: it stays side by side.
  const swipe = mode === "swipe" && s.base && s.cur && !s.sizeMismatch;
  $("#panes").classList.toggle("swipe", Boolean(swipe));
  const diff = !swipe && s.cur && s.cur.mask;
  $("#title").textContent = s.key;
  $("#meta").textContent = [s.status, pctText(s.pct), s.sizeMismatch && s.base && s.cur ? "size " + s.base.w + "×" + s.base.h + " → " + s.cur.w + "×" + s.cur.h + ", no pixel diff" : "", s.stable ? "" : "⚠ never settled"].filter(Boolean).join(" · ");
  $("#pccap").textContent = swipe ? "Swipe: baseline ◀ ▶ current" : diff ? "Changes" : "Current";
  fill("pb", s.base, "No baseline: new screen", s.base ? [el("img", { src: s.base.src, alt: "Baseline of " + s.key, draggable: "false" })] : []);
  const cur = s.cur && el("img", { src: s.cur.src, alt: "Current capture of " + s.key, draggable: "false", class: diff ? "dim" : null });
  const layers = !s.cur ? [] : swipe
    ? [el("img", { src: s.base.src, alt: "", draggable: "false" }), cur, divider()]
    : [cur, diff ? el("img", { src: s.cur.mask, alt: "Changed pixels", class: "mask", draggable: "false" }) : null].filter(Boolean);
  fill("pc", s.cur, "Not captured in this run: accepting removes its baseline", layers);
  $("#swipe").hidden = !swipe;
  $("#swipe").disabled = !swipe;
  if (swipe) swiped();
  syncDecision();
  $("#gutter").replaceChildren(...(s.cur ? s.cur.bands : []).map(([t, h]) => {
    const b = el("button", { type: "button", class: "band", style: "top:" + t + "%;height:" + h + "%", "aria-label": "Jump to change at " + Math.round(t) + "% down" });
    b.addEventListener("click", () => scrollToPct(t + h / 2));
    return b;
  }));
  $("#intent").textContent = s.intent ? "Intent: " + s.intent : "";
  const kind = { "+": "add", "-": "del", "~": "mod", "↕": "move" };
  const items = s.changes.map((c) => {
    const li = el("li", { tabindex: "0", class: kind[c.text[0]] || "mod" }, el("span", { class: "sig" }, c.text[0]), c.text.slice(1).trim());
    li.addEventListener("mouseenter", () => highlight(c));
    li.addEventListener("focus", () => highlight(c));
    li.addEventListener("mouseleave", () => highlight(null));
    li.addEventListener("click", () => { highlight(c); const r = c.a[0] || c.b[0]; if (r) scrollToPct(r[1] + r[3] / 2); });
    return li;
  });
  const none = { new: "New screen: no baseline yet.", missing: "In the baseline, not captured in this run.", unchanged: "No changes." }[s.status] || "Pixels changed; no accessibility changes.";
  $("#changes").replaceChildren(...(items.length ? items : [el("li", { class: "none" }, none)]));
  $("#nchanges").textContent = items.length ? String(items.length) : "";
  const masked = (s.base ? s.base.masks.length : 0) + (s.cur ? s.cur.masks.length : 0);
  $("#masknote").textContent = masked ? "Hatched: determinism masks, ignored by the diff." : "";
  $("#annotated").hidden = !s.annotated;
  if (s.annotated) $("#annotated").setAttribute("href", s.annotated);
  applyZoom();
  for (const sc of scrolls) { sc.scrollTop = 0; sc.scrollLeft = 0; }
}
function highlight(c) {
  for (const [id, rs] of [["pb", c ? c.b : []], ["pc", c ? c.a : []]]) {
    const hl = $("#" + id + " .hl");
    if (hl) hl.replaceChildren(...rs.map((r) => rect(r, "")));
  }
}
const swipeTo = (canvas, x) => { const r = canvas.getBoundingClientRect(); $("#swipe").value = Math.round(((x - r.left) / r.width) * 100); swiped(); };
function divider() {
  // The line itself drags, by mouse or touch, on any screen width; the grip shows it can.
  const d = el("div", { class: "divider" }, el("span", { class: "grip", "aria-hidden": "true" }));
  d.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const at = (m) => swipeTo(d.parentElement, m.clientX);
    d.setPointerCapture(e.pointerId);
    d.addEventListener("pointermove", at);
    d.addEventListener("lostpointercapture", () => d.removeEventListener("pointermove", at), { once: true });
  });
  return d;
}
function swiped() {
  const v = $("#swipe").value, c = canvasOf("pc"), imgs = c.querySelectorAll("img");
  if (imgs[1]) imgs[1].style.clipPath = "inset(0 0 0 " + v + "%)";
  const d = c.querySelector(".divider");
  if (d) d.style.left = v + "%";
}
function setMode(m) {
  mode = m;
  for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === m));
  show();
}
function fromHash() {
  const key = decodeURIComponent(location.hash.slice(1));
  const i = D.screens.findIndex((s) => s.key === key);
  idx = i >= 0 ? i : 0;
  show();
}
const go = (d) => { const s = D.screens[Math.min(D.screens.length - 1, Math.max(0, idx + d))]; if (s) location.hash = encodeURIComponent(s.key); };
function copy() {
  const code = $("#accept"), done = () => { $("#copy").textContent = "Copied"; setTimeout(() => ($("#copy").textContent = "Copy command"), 1200); };
  const select = () => { const r = document.createRange(); r.selectNodeContents(code); getSelection().removeAllRanges(); getSelection().addRange(r); };
  navigator.clipboard ? navigator.clipboard.writeText(code.textContent).then(done, select) : select();
}
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : $("#stage").requestFullscreen && $("#stage").requestFullscreen());

for (const sc of scrolls) {
  // Synced pan: copy the position only where it differs, so the echo event is a no-op.
  sc.addEventListener("scroll", () => {
    for (const o of scrolls) if (o !== sc && o.offsetParent) {
      if (Math.abs(o.scrollTop - sc.scrollTop) > 1) o.scrollTop = sc.scrollTop;
      if (Math.abs(o.scrollLeft - sc.scrollLeft) > 1) o.scrollLeft = sc.scrollLeft;
    }
  });
  sc.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.button !== 0 || (e.pointerType === "touch" && narrow.matches)) return; // stacked panes: a swipe scrolls the page
    const x = e.clientX, y = e.clientY, l = sc.scrollLeft, t = sc.scrollTop;
    const move = (m) => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) > 4) dragged = true; sc.scrollLeft = l - (m.clientX - x); sc.scrollTop = t - (m.clientY - y); };
    sc.setPointerCapture(e.pointerId);
    sc.addEventListener("pointermove", move);
    sc.addEventListener("lostpointercapture", () => sc.removeEventListener("pointermove", move), { once: true });
  });
  // Swipe mode: a click or tap on the image moves the line there (a pan is not a click).
  sc.addEventListener("click", (e) => {
    // A mouse press captures the pointer, so the click lands on the pane, not the image: hit-test the canvas box.
    const c = sc.querySelector(".canvas"), r = c && c.getBoundingClientRect();
    const inside = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!dragged && inside && c.querySelector(".divider")) swipeTo(c, e.clientX);
  });
  sc.addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.01)); } }, { passive: false });
}
for (const b of document.querySelectorAll("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
$("#zin").addEventListener("click", () => zoomBy(1.25));
$("#zout").addEventListener("click", () => zoomBy(0.8));
$("#fit").addEventListener("click", () => setZoom(0));
$("#one").addEventListener("click", () => setZoom(1));
$("#full").addEventListener("click", fullscreen);
if (served) {
  $("#yes").addEventListener("click", () => decide("accept"));
  $("#no").addEventListener("click", () => decide("decline"));
  $("#note").addEventListener("input", () => { const d = decided.get(D.screens[idx].key); if (d) d.note = $("#note").value; });
  $("#send").addEventListener("click", send);
  addEventListener("beforeunload", (e) => { if (decided.size && !sent) e.preventDefault(); });
} else $("#copy").addEventListener("click", copy);
$("#help").addEventListener("click", () => $("#keys").showModal());
const sysDark = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme || (sysDark.matches ? "dark" : "light")) === "dark";
function syncTheme() {
  const b = $("#theme"), label = "Switch to " + (isDark() ? "light" : "dark") + " mode";
  b.dataset.dark = String(isDark());
  b.setAttribute("aria-label", label);
  b.title = label;
}
$("#theme").addEventListener("click", () => {
  const t = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("lookci-theme", t); } catch {}
  syncTheme();
});
sysDark.addEventListener("change", syncTheme);
syncTheme();
$("#swipe").addEventListener("input", swiped);
addEventListener("hashchange", fromHash);
addEventListener("resize", applyZoom);
document.addEventListener("fullscreenchange", applyZoom);
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.matches("input[type=range],input[type=text],textarea"))) return;
  const s = D.screens[idx], k = e.key, keys = $("#keys");
  // The open sheet is modal: only ? (or Esc, handled by the dialog) closes it.
  if (keys.open) { if (k === "?") { keys.close(); e.preventDefault(); } return; }
  if (k === "?") keys.showModal();
  else if (k === "j" || k === "ArrowDown") go(1);
  else if (k === "k" || k === "ArrowUp") go(-1);
  else if (k === "s") setMode(mode === "side" ? "swipe" : "side");
  else if ((k === "ArrowLeft" || k === "ArrowRight") && mode === "swipe") { const r = $("#swipe"); r.value = +r.value + (k === "ArrowLeft" ? -5 : 5); swiped(); }
  else if (k === "0") setZoom(0);
  else if (k === "1") setZoom(1);
  else if (k === "+" || k === "=") zoomBy(1.25);
  else if (k === "-") zoomBy(0.8);
  else if (k === "f") fullscreen();
  else if (k === "x" && !served && s) tick(s.key, !picked.has(s.key));
  else if (k === "c" && !served) copy();
  else if (k === "a" && served) decide("accept");
  else if (k === "d" && served) decide("decline");
  else return;
  e.preventDefault();
});
fromHash();
})();`;
