// Maestro view hierarchy JSON → normalized A11yNode (docs/05-spec.md §3.1, D15).
// Supports both `maestro mcp` `inspect_screen` ({ ui_schema, elements }) and CLI `maestro hierarchy` ({ attributes, children }).
// Strips iOS system status-bar sibling windows (live wall-clock time leaks into a11y even with `simctl status_bar override`)
// and derives the root frame from the app child when Maestro emits a synthetic [0,0][0,0] root.
// Android (D21, spike S2): bounds are px, so frames become dp via the capture's density; roles come from `cls` + `clickable`;
// SystemUI windows (status bar) are stripped and their measured height becomes the tree's top inset.
import type { A11yNode, Frame } from "./a11y.ts";

type CliNode = {
  attributes?: Record<string, unknown>;
  children?: CliNode[];
  clickable?: boolean;
};

type CompactNode = {
  b?: unknown;
  a11y?: unknown;
  txt?: unknown;
  title?: unknown;
  rid?: unknown;
  cls?: unknown;
  val?: unknown;
  hint?: unknown;
  clickable?: unknown;
  c?: CompactNode[];
};

const EMPTY_FRAME: Frame = { x: 0, y: 0, width: 0, height: 0 };
const MAX_STATUS_BAR_PT = 64;

function parseBounds(b: string | undefined): Frame {
  const n = String.raw`(-?\d+(?:\.\d+)?)`;
  const m = new RegExp(String.raw`^\[${n},${n}\]\[${n},${n}\]$`).exec(b ?? "");
  if (!m) return { ...EMPTY_FRAME };
  const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined); // untrusted output: non-empty strings only
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function buildNode(fields: {
  role?: string;
  bounds?: string;
  label?: string;
  id?: string;
  value?: string;
  hint?: string;
  clickable?: boolean;
  children?: A11yNode[];
}): A11yNode {
  const role = fields.role ?? (fields.clickable === true ? "button" : fields.hint ? "textfield" : fields.label ? "text" : "other");
  const node: A11yNode = { role, frame: parseBounds(fields.bounds) };
  if (fields.label) node.label = fields.label;
  if (fields.id) node.id = fields.id;
  if (fields.value) node.value = fields.value;
  if (fields.children?.length) node.children = fields.children;
  return node;
}

function convertCli(raw: CliNode): A11yNode {
  const attr = raw.attributes ?? {};
  const a = (k: string) => str(attr[k]);
  return buildNode({
    bounds: a("bounds"),
    label: a("accessibilityText") ?? a("text") ?? a("title"),
    id: a("resource-id"),
    value: a("value"),
    hint: a("hintText"),
    clickable: raw.clickable === true,
    children: raw.children?.map(convertCli),
  });
}

function convertCompact(raw: CompactNode): A11yNode {
  return buildNode({
    bounds: str(raw.b),
    label: str(raw.a11y) ?? str(raw.txt) ?? str(raw.title),
    id: str(raw.rid),
    value: str(raw.val),
    hint: str(raw.hint),
    clickable: raw.clickable === true,
    children: raw.c?.map(convertCompact),
  });
}

const dp = (px: number, k: number) => Math.round(px * k * 100) / 100;

/** Roles from the widget class, then `clickable` (spike S2: class names are real on Android, unlike iOS elementType). */
function androidRole(cls: string | undefined, clickable: boolean, label: boolean): string {
  const c = cls?.slice(cls.lastIndexOf(".") + 1) ?? "";
  if (/EditText$|^AutoCompleteTextView$|^SearchView$/.test(c)) return "textfield";
  if (/^(Image)?Button$|^MaterialButton$/.test(c)) return "button";
  if (/^(CheckBox|RadioButton|CheckedTextView)$/.test(c)) return "checkbox";
  if (/^(Switch|SwitchCompat|SwitchMaterial|ToggleButton)$/.test(c)) return "switch";
  if (/^(SeekBar|Slider|RangeSlider)$/.test(c)) return "slider";
  if (clickable) return "button";
  if (c === "ImageView" && label) return "image";
  return label ? "text" : "other";
}

function convertAndroid(raw: CompactNode, k: number): A11yNode {
  const label = str(raw.a11y) ?? str(raw.txt) ?? str(raw.title);
  const node = buildNode({
    role: androidRole(str(raw.cls), raw.clickable === true, Boolean(label)),
    bounds: str(raw.b),
    label,
    id: str(raw.rid),
    value: str(raw.val),
    children: raw.c?.map((c) => convertAndroid(c, k)),
  });
  const f = node.frame;
  node.frame = { x: dp(f.x, k), y: dp(f.y, k), width: dp(f.width, k), height: dp(f.height, k) };
  return node;
}

const SYSTEM_UI = "com.android.systemui:";
const GESTURE_BAR_DP = 24; // shortcut: the gesture handle is not in Maestro's tree; 24 dp measured on API 36 (3-button nav is 48). Upgrade if a 3-button AVD shows its nav window.
const firstId = (n: A11yNode): string | undefined => n.id ?? n.children?.map(firstId).find(Boolean);
const area = (f: Frame) => f.width * f.height;

/** Maestro lists windows under a bounds-less root: the app's, SystemUI's status bar, sometimes an IME or dialog. */
function normalizeAndroid(elements: A11yNode[]): A11yNode {
  const windows = elements.flatMap((e) => (isEmptyFrame(e.frame) && e.children ? e.children : [e]));
  const system = windows.filter((w) => firstId(w)?.startsWith(SYSTEM_UI));
  const app = windows.filter((w) => !system.includes(w));
  const shown = app.length ? app : windows;
  const main = shown.reduce((a, b) => (area(b.frame) > area(a.frame) ? b : a), shown[0] ?? { role: "other", frame: { ...EMPTY_FRAME } });
  const frame = { ...main.frame };
  const top = Math.max(0, ...system.filter((w) => w.frame.y <= 1 && w.frame.height > 0).map((w) => w.frame.y + w.frame.height));
  const nav = system.find((w) => w.frame.y > frame.height / 2 && Math.abs(w.frame.y + w.frame.height - frame.height) <= 1);
  return {
    role: "other",
    frame,
    platform: "android",
    insets: { top: top || 24, bottom: nav ? nav.frame.height : GESTURE_BAR_DP },
    ...(shown.length ? { children: shown } : {}),
  };
}

const isStatusBarBand = (f: Frame) => f.x >= 0 && f.y === 0 && f.width > 0 && f.height > 0 && f.height <= MAX_STATUS_BAR_PT;
const isPlainContainer = (n: A11yNode) => !n.label && !n.id && !n.value;
const isEmptyFrame = (f: Frame) => f.width === 0 && f.height === 0;

/** iOS SpringBoard status bar overlay: either a [0,0][W,<=64] top-level band or a 0x0 wrapper containing only status-bar bands. */
function isStatusBarOverlay(n: A11yNode): boolean {
  if (!isPlainContainer(n)) return false;
  if (isStatusBarBand(n.frame)) return true;
  return isEmptyFrame(n.frame) && Boolean(n.children?.length) && n.children!.every(isStatusBarOverlay);
}

function normalizeRoot(root: A11yNode): A11yNode {
  const kept = root.children ? root.children.filter((c) => !isStatusBarOverlay(c)) : undefined;
  const children = kept?.length ? kept : undefined;
  let frame = root.frame;
  if (isEmptyFrame(frame) && children) {
    const app = children.find((c) => c.frame.width > 0 && c.frame.height > 0);
    if (app) frame = { ...app.frame };
  }
  const out: A11yNode = { role: root.role, frame };
  if (root.label) out.label = root.label;
  if (root.id) out.id = root.id;
  if (root.value) out.value = root.value;
  if (children) out.children = children;
  return out;
}

function normalizeElements(elements: A11yNode[]): A11yNode {
  const kept = elements.filter((e) => !isStatusBarOverlay(e));
  const nodes = kept.length ? kept : elements;
  if (nodes.length === 1) return nodes[0]!;
  const app = nodes.find((n) => n.frame.width > 0 && n.frame.height > 0);
  return { role: "other", frame: app ? { ...app.frame } : { ...EMPTY_FRAME }, ...(nodes.length ? { children: nodes } : {}) };
}

const isCliNode = (v: unknown): v is CliNode =>
  isObj(v) &&
  (v.attributes === undefined || isObj(v.attributes)) &&
  (v.children === undefined || (Array.isArray(v.children) && v.children.every(isCliNode)));

const isCompactNode = (v: unknown): v is CompactNode =>
  isObj(v) && (v.c === undefined || (Array.isArray(v.c) && v.c.every(isCompactNode)));

/** Match a balanced `{...}` object starting at `start`, respecting JSON strings and escapes. Returns end index or -1. */
function matchBalancedObject(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (inString) {
      if (escape) escape = false;
      else if (ch === 92 /* \ */) escape = true;
      else if (ch === 34 /* " */) inString = false;
      continue;
    }
    if (ch === 34 /* " */) inString = true;
    else if (ch === 123 /* { */) depth++;
    else if (ch === 125 /* } */) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** O(n) generator of candidate JSON object slices starting at column 0 (plus whole trimmed text fast path). */
function* jsonObjectSlices(text: string): Generator<string> {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) yield trimmed;
  let i = 0;
  while (i < text.length) {
    const start = i === 0 && text.charCodeAt(0) === 123 ? 0 : text.indexOf("\n{", i);
    if (start < 0) break;
    const objStart = text.charCodeAt(start) === 123 ? start : start + 1;
    const end = matchBalancedObject(text, objStart);
    if (end > objStart) {
      yield text.slice(objStart, end + 1);
      i = end + 1;
    } else {
      i = objStart + 1;
    }
  }
}

/** `density` (dpi, from `wm density`) is needed only for Android trees. */
export function fromMaestroHierarchy(stdout: string, opts: { density?: number } = {}): A11yNode {
  for (const slice of jsonObjectSlices(stdout)) {
    let raw: unknown;
    try {
      raw = JSON.parse(slice);
    } catch {
      continue;
    }
    if (!isObj(raw)) continue;
    if (Array.isArray(raw.elements) && raw.elements.every(isCompactNode)) {
      if (isObj(raw.ui_schema) && raw.ui_schema.platform === "android") {
        const k = 160 / (opts.density ?? 160); // shortcut: no density given means 1 px = 1 dp; capture always passes it
        return normalizeAndroid(raw.elements.map((e) => convertAndroid(e, k)));
      }
      return normalizeElements(raw.elements.map(convertCompact));
    }
    if (isCliNode(raw) && ("attributes" in raw || "children" in raw)) {
      return normalizeRoot(convertCli(raw));
    }
  }
  throw new Error(`Could not read \`maestro hierarchy\` output: ${stdout.slice(0, 200)}`);
}
