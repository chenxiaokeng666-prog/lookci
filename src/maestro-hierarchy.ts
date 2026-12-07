// `maestro hierarchy` JSON → normalized A11yNode (docs/05-spec.md §3.1).
// shortcut: node shape and roles are ASSUMED until spike S1 records real output (docs/04); replace
// test/fixtures/maestro-hierarchy-assumed.json with the real fixture and fix this mapping then.
import type { A11yNode, Frame } from "./a11y.ts";

type RawNode = {
  attributes?: Record<string, unknown>;
  children?: RawNode[];
  clickable?: boolean;
};

function parseBounds(b: string | undefined): Frame {
  const n = String.raw`(-?\d+(?:\.\d+)?)`;
  const m = new RegExp(String.raw`^\[${n},${n}\]\[${n},${n}\]$`).exec(b ?? "");
  if (!m) return { x: 0, y: 0, width: 0, height: 0 };
  const [x1, y1, x2, y2] = m.slice(1).map(Number) as [number, number, number, number];
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

function convert(raw: RawNode): A11yNode {
  const attr = raw.attributes ?? {};
  const a = (k: string) => (typeof attr[k] === "string" && attr[k] ? attr[k] : undefined); // untrusted output: strings only
  const label = a("accessibilityText") ?? a("text") ?? a("title");
  const node: A11yNode = { role: raw.clickable === true ? "button" : label ? "text" : "other", frame: parseBounds(a("bounds")) };
  if (label) node.label = label;
  const id = a("resource-id"), value = a("value");
  if (id) node.id = id;
  if (value) node.value = value;
  if (raw.children?.length) node.children = raw.children.map(convert);
  return node;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNode = (v: unknown): v is RawNode =>
  isObj(v) &&
  (v.attributes === undefined || isObj(v.attributes)) &&
  (v.children === undefined || (Array.isArray(v.children) && v.children.every(isNode)));

export function fromMaestroHierarchy(stdout: string): A11yNode {
  // Maestro may log lines around the JSON: try objects that start and end on their own lines,
  // and accept only a hierarchy-shaped root (a JSON log line is not the tree).
  const starts = [...stdout.matchAll(/^\{/gm)].map((m) => m.index);
  const ends = [...stdout.matchAll(/\}[ \t]*$/gm)].map((m) => m.index).reverse();
  for (const start of starts) {
    for (const end of ends.filter((e) => e > start)) {
      let raw: unknown;
      try {
        raw = JSON.parse(stdout.slice(start, end + 1));
      } catch {
        continue;
      }
      if (isNode(raw) && ("attributes" in raw || "children" in raw)) return convert(raw);
    }
  }
  throw new Error(`Could not read \`maestro hierarchy\` output: ${stdout.slice(0, 200)}`);
}
