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

/** The `?` sheet; the page script's key handler must match (a test checks). */
const SHORTCUTS: [string[], string][] = [
  [["j", "↓"], "Next screen"],
  [["k", "↑"], "Previous screen"],
  [["s"], "Side by side ⇄ swipe"],
  [["←", "→"], "Move the swipe line"],
  [["0"], "Fit"],
  [["1"], "Actual size (1:1)"],
  [["+", "-"], "Zoom in, out"],
  [["f"], "Fullscreen"],
  [["x"], "Tick this screen for accept"],
  [["c"], "Copy the accept command"],
  [["?"], "Show or hide this sheet"],
];

/** `narrowed`: the page shows a `--screens` slice, so the default accept line names those screens instead of the whole run. */
export function reviewPage(run: { runId: string; fingerprintId: string }, screens: ViewerScreen[], narrowed = false): string {
  const sorted = [...screens].sort(
    (a, b) => ORDER[a.result.status] - ORDER[b.result.status] || (a.result.screen < b.result.screen ? -1 : a.result.screen > b.result.screen ? 1 : 0),
  );
  const data = sorted.map(toData);
  const scope = narrowed ? sorted.map((s) => s.result.screen).sort() : [];
  // `<` escaped: a label containing `</script>` or `<!--` stays inside the data block.
  const json = JSON.stringify({ runId: run.runId, scope, screens: data }).replace(/</g, "\\u003c");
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
<style>${CSS}</style></head>
<body>
<header><span class="brand"><span class="logo" aria-hidden="true"></span>lookci</span><span class="muted">review</span>
<span class="run mono" title="fingerprint ${esc(run.fingerprintId)}">${esc(run.runId)}</span><span class="grow"></span>
<button type="button" id="help" aria-haspopup="dialog" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">?</button></header>
<dialog id="keys" aria-labelledby="keys-title"><h2 id="keys-title">Keyboard shortcuts</h2><dl>${SHORTCUTS.map(
    ([keys, what]) => `<dt>${keys.map((k) => `<kbd>${k}</kbd>`).join(" ")}</dt><dd>${what}</dd>`,
  ).join("")}</dl><p class="muted">Ctrl or ⌘ + scroll zooms; drag pans. Both panes move together.</p>
<form method="dialog"><button>Close</button></form></dialog>
<main>
<nav aria-label="Screens"><p id="counts"></p><ol id="screens"></ol>
<div class="accept"><p><strong>Accept</strong> from a terminal (humans only). Tick screens to narrow it.</p>
<code id="accept">${esc(acceptCommand(run.runId, scope))}</code><button id="copy" type="button">Copy</button></div></nav>
<section id="stage" aria-label="Images">
<div class="toolbar"><h1 id="title"></h1><span id="meta" class="muted"></span><span class="grow"></span>
<span role="group" aria-label="View"><button type="button" data-mode="side" aria-pressed="true">Side by side</button><button type="button" data-mode="swipe" aria-pressed="false">Swipe</button></span>
<span role="group" aria-label="Zoom"><button type="button" id="zout" aria-label="Zoom out">−</button><output id="zoom">Fit</output><button type="button" id="zin" aria-label="Zoom in">+</button>
<button type="button" id="fit">Fit</button><button type="button" id="one">1:1</button><button type="button" id="full" aria-label="Fullscreen">⛶</button></span></div>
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

const CSS = `:root{--bg:#f3f4f6;--panel:#fff;--well:#e9ebef;--fg:#111318;--muted:#667085;--line:#e3e5ea;--accent:#2563eb;--sel:#eaf0fe;--red:#e5484d;--green:#2f9e66;--amber:#c27c0e;--gray:#98a2b3;--shadow:0 1px 2px rgba(16,24,40,.08),0 6px 20px rgba(16,24,40,.08);color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0d0f13;--panel:#15181e;--well:#0f1115;--fg:#e8eaef;--muted:#98a0ad;--line:#262b34;--accent:#7aa2ff;--sel:#1b2640;--gray:#5d6673;--shadow:0 1px 2px rgba(0,0,0,.4),0 6px 20px rgba(0,0,0,.35)}}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;overflow:hidden;-webkit-font-smoothing:antialiased}
.muted{color:var(--muted)}.mono{font:12px ui-monospace,Menlo,monospace}.grow{flex:1}
a{color:var(--accent)}
kbd{display:inline-block;min-width:20px;font:11px/18px ui-monospace,Menlo,monospace;text-align:center;border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;padding:0 5px;background:var(--panel)}
header{display:flex;gap:10px;align-items:center;padding:8px 14px;background:var(--panel);border-bottom:1px solid var(--line)}
.brand{display:inline-flex;align-items:center;gap:7px;font-weight:700;font-size:14px;letter-spacing:-.01em}
.logo{width:16px;height:16px;border-radius:5px;background:linear-gradient(135deg,var(--accent),var(--red))}
.run{color:var(--muted);padding:2px 8px;border-radius:6px;background:var(--bg)}
#help{width:28px;height:28px;padding:0;border-radius:50%;font-weight:700}
main{flex:1;min-height:0;display:grid;grid-template-columns:240px minmax(0,1fr) 300px}
nav,aside{background:var(--panel);min-height:0;overflow:auto}
nav{display:flex;flex-direction:column;border-right:1px solid var(--line)}
#counts{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0;padding:12px 14px 6px;color:var(--muted);font-size:12px}
.c{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.dot{flex:none;display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--gray)}
.dot.changed{background:var(--red)}.dot.new{background:var(--green)}.dot.missing{background:var(--amber)}
#screens{list-style:none;margin:0;padding:0 8px 8px;flex:1}
#screens .group{display:flex;justify-content:space-between;padding:12px 8px 4px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
#screens li:not(.group){display:flex;align-items:center;gap:8px;padding:2px 8px;border-radius:7px}
#screens li:not(.group):hover{background:var(--bg)}
#screens li[aria-current]{background:var(--sel);box-shadow:inset 2px 0 0 var(--accent)}
#screens a{flex:1;min-width:0;display:flex;align-items:center;gap:8px;color:inherit;text-decoration:none;padding:4px 0}
#screens .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#screens li[aria-current] .name{font-weight:600}
.pct{font-variant-numeric:tabular-nums;color:var(--muted);font-size:12px}
input[type=checkbox]{margin:0;accent-color:var(--accent)}
.accept{border-top:1px solid var(--line);padding:12px 14px}.accept p{margin:0 0 8px;color:var(--muted);font-size:12px}.accept strong{color:var(--fg)}
#accept{display:block;font:12px/1.5 ui-monospace,Menlo,monospace;background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:8px 10px;margin-bottom:8px;overflow-wrap:anywhere;user-select:all}
button{font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:7px;padding:4px 10px;cursor:pointer}
button:hover{background:var(--bg)}
button[aria-pressed=true]{background:var(--sel);border-color:var(--accent);color:var(--accent)}
#copy{width:100%}
[role=group]{display:inline-flex;gap:4px;align-items:center}output{min-width:72px;text-align:center;font-variant-numeric:tabular-nums;color:var(--muted)}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
#stage{display:flex;flex-direction:column;min-width:0;min-height:0}
.toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px}.toolbar h1{font-size:16px;margin:0;letter-spacing:-.01em}
#panes{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 10px minmax(0,1fr);gap:10px;padding:0 14px 14px}
#panes.swipe{grid-template-columns:minmax(0,1fr)}#panes.swipe #pb,#panes.swipe #gutter{display:none}
.pane{margin:0;display:flex;flex-direction:column;min-width:0;min-height:0}
figcaption{height:24px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.scroll{flex:1;min-height:0;display:flex;overflow:auto;background:var(--well);border:1px solid var(--line);border-radius:10px;cursor:grab;touch-action:none}
.scroll:active{cursor:grabbing}
.canvas{position:relative;flex:none;margin:auto;background:#fff;box-shadow:var(--shadow)}.canvas:not([data-w]){background:none;box-shadow:none}
.canvas img{position:absolute;inset:0;width:100%;height:100%;display:block;user-select:none;-webkit-user-drag:none}
.canvas img.dim{opacity:.3}.canvas img.mask{filter:drop-shadow(0 0 1px #f00) drop-shadow(0 0 1px #f00)}
.canvas .divider{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--accent);box-shadow:0 0 0 1px rgba(255,255,255,.6)}
.empty{margin:auto;padding:24px;color:var(--muted);text-align:center}
.hatch{position:absolute;background:repeating-linear-gradient(45deg,rgba(120,120,120,.55) 0 3px,transparent 3px 8px);outline:1px dashed #777}
.hl>div{position:absolute;outline:2px solid var(--accent);background:rgba(37,99,235,.14);border-radius:2px}
#gutter{position:relative;margin-top:24px;background:var(--well);border-radius:5px}
.band{position:absolute;left:0;right:0;min-height:3px;padding:0;border:0;border-radius:3px;background:var(--red)}.band:hover{background:var(--red);filter:brightness(1.15)}
#swipe{margin:0 14px 12px;accent-color:var(--accent)}
aside{border-left:1px solid var(--line);padding:6px 16px 16px}aside h2{display:flex;align-items:center;gap:8px;font-size:14px}
.count{font:600 11px/18px system-ui,sans-serif;padding:0 7px;border-radius:9px;background:var(--bg);color:var(--muted)}.count:empty{display:none}
#intent{font-style:italic;padding:8px 10px;border-radius:7px;background:var(--bg)}#intent:empty{display:none}
#changes{list-style:none;margin:0;padding:0;display:grid;gap:4px;font:12px/1.5 ui-monospace,Menlo,monospace}
#changes li{padding:6px 10px;border-radius:7px;cursor:pointer;overflow-wrap:anywhere;border:1px solid var(--line);border-left:3px solid var(--line)}
#changes li:hover,#changes li:focus{background:var(--sel);outline:none}
#changes .add{border-left-color:var(--green)}#changes .del{border-left-color:var(--red)}#changes .mod{border-left-color:var(--amber)}#changes .move{border-left-color:var(--accent)}#changes .none{cursor:default;color:var(--muted);border:0;padding:0}
#keys{border:1px solid var(--line);border-radius:12px;padding:18px 20px;background:var(--panel);color:var(--fg);box-shadow:var(--shadow);width:min(420px,calc(100vw - 32px))}
#keys::backdrop{background:rgba(0,0,0,.35)}#keys h2{margin:0 0 12px;font-size:15px}
#keys dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0 0 12px;align-items:center}#keys dt{white-space:nowrap}#keys dd{margin:0}
#keys form{text-align:right}
#stage:fullscreen{background:var(--bg)}
@media (max-width:900px){body{overflow:auto;height:auto}main{grid-template-columns:minmax(0,1fr)}nav{max-height:38vh;border-right:0;border-bottom:1px solid var(--line)}
#panes{flex:none;grid-template-columns:minmax(0,1fr)}#gutter{display:none}.pane{height:70vh}.scroll{touch-action:auto}
aside{border-left:0;border-top:1px solid var(--line)}}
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
let idx = 0, zoom = 0, mode = "side"; // zoom 0 = fit
const narrow = matchMedia("(max-width:900px)");

const acceptLine = () => {
  const keys = picked.size ? D.screens.filter((s) => picked.has(s.key)).map((s) => s.key) : D.scope;
  return "lookci accept --run " + D.runId + (keys.length ? " --screen " + keys.join(",") : "");
};
const tick = (key, on) => { on ? picked.add(key) : picked.delete(key); $("#accept").textContent = acceptLine(); renderList(); };

const count = (st) => D.screens.filter((s) => s.status === st).length;
const STATUSES = ["changed", "new", "missing", "unchanged"];
$("#counts").replaceChildren(...STATUSES.filter(count).map((st) => el("span", { class: "c " + st }, el("i", { class: "dot " + st }), count(st) + " " + st)));
function renderList() {
  // Screens arrive sorted by status, so a header starts each status group.
  $("#screens").replaceChildren(...D.screens.flatMap((s, i) => {
    const cb = el("input", { type: "checkbox", checked: picked.has(s.key), "aria-label": "Include " + s.key + " in the accept command" });
    cb.addEventListener("change", () => tick(s.key, cb.checked));
    const a = el("a", { href: "#" + encodeURIComponent(s.key), title: s.key + " · " + s.status }, el("i", { class: "dot " + s.status }), el("span", { class: "name" }, s.key), el("span", { class: "pct" }, s.status === "unchanged" ? "" : pctText(s.pct)));
    const row = el("li", { "aria-current": i === idx ? "page" : null }, cb, a);
    return i && D.screens[i - 1].status === s.status ? [row] : [el("li", { class: "group" }, s.status, el("span", {}, String(count(s.status)))), row];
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
    ? [el("img", { src: s.base.src, alt: "", draggable: "false" }), cur, el("div", { class: "divider" })]
    : [cur, diff ? el("img", { src: s.cur.mask, alt: "Changed pixels", class: "mask", draggable: "false" }) : null].filter(Boolean);
  fill("pc", s.cur, "Not captured in this run: accepting removes its baseline", layers);
  $("#swipe").hidden = !swipe;
  $("#swipe").disabled = !swipe;
  if (swipe) swiped();
  $("#gutter").replaceChildren(...(s.cur ? s.cur.bands : []).map(([t, h]) => {
    const b = el("button", { type: "button", class: "band", style: "top:" + t + "%;height:" + h + "%", "aria-label": "Jump to change at " + Math.round(t) + "% down" });
    b.addEventListener("click", () => scrollToPct(t + h / 2));
    return b;
  }));
  $("#intent").textContent = s.intent ? "Intent: " + s.intent : "";
  const kind = { "+": "add", "-": "del", "~": "mod", "↕": "move" };
  const items = s.changes.map((c) => {
    const li = el("li", { tabindex: "0", class: kind[c.text[0]] || "mod" }, c.text);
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
  const code = $("#accept"), done = () => { $("#copy").textContent = "Copied"; setTimeout(() => ($("#copy").textContent = "Copy"), 1200); };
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
    if (e.button !== 0 || (e.pointerType === "touch" && narrow.matches)) return; // stacked panes: a swipe scrolls the page
    const x = e.clientX, y = e.clientY, l = sc.scrollLeft, t = sc.scrollTop;
    const move = (m) => { sc.scrollLeft = l - (m.clientX - x); sc.scrollTop = t - (m.clientY - y); };
    sc.setPointerCapture(e.pointerId);
    sc.addEventListener("pointermove", move);
    sc.addEventListener("lostpointercapture", () => sc.removeEventListener("pointermove", move), { once: true });
  });
  sc.addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.01)); } }, { passive: false });
}
for (const b of document.querySelectorAll("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
$("#zin").addEventListener("click", () => zoomBy(1.25));
$("#zout").addEventListener("click", () => zoomBy(0.8));
$("#fit").addEventListener("click", () => setZoom(0));
$("#one").addEventListener("click", () => setZoom(1));
$("#full").addEventListener("click", fullscreen);
$("#copy").addEventListener("click", copy);
$("#help").addEventListener("click", () => $("#keys").showModal());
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
  else if (k === "x" && s) tick(s.key, !picked.has(s.key));
  else if (k === "c") copy();
  else return;
  e.preventDefault();
});
fromHash();
})();`;
