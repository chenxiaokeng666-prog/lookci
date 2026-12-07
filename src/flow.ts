// Split a Maestro flow at its takeScreenshot steps (D10, spike S1 option A).
// lookci runs each segment, then settles and takes the screenshot + a11y tree itself.
import { parseAllDocuments, stringify } from "yaml";

export type Segment = {
  screen: string;
  /** Header + `---` + the commands since the previous screenshot. */
  yaml: string;
  commandCount: number;
};

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function screenshotName(cmd: unknown): string | undefined {
  if (typeof cmd !== "object" || cmd === null || !("takeScreenshot" in cmd)) return undefined;
  const arg = (cmd as { takeScreenshot: unknown }).takeScreenshot;
  const name = typeof arg === "object" && arg !== null && "path" in arg ? (arg as { path: unknown }).path : arg;
  if (typeof name !== "string" || !SAFE_NAME.test(name)) {
    throw new Error(`Invalid screen name ${JSON.stringify(name)}: use letters, digits, ".", "_" or "-"`);
  }
  return name;
}

// shortcut: takeScreenshot inside runFlow / repeat / retry is not seen; inline those flows or upgrade when a design partner needs it.
export function splitFlow(text: string): { segments: Segment[] } {
  const docs = parseAllDocuments(text);
  const errors = docs.flatMap((d) => d.errors);
  if (errors.length) throw new Error(`Invalid flow YAML: ${errors[0]!.message}`);
  const parts: unknown[] = docs.map((d) => d.toJS()).filter((v) => v != null); // a trailing `---` adds an empty doc
  const h = parts.length === 2 ? parts[0] : {};
  if (typeof h !== "object" || h === null || Array.isArray(h)) throw new Error("Flow header before `---` must be a mapping (appId: …)");
  if (parts.length > 2) throw new Error("Flow must be one optional header, `---`, then a list of commands");
  const header = parts.length > 1 ? stringify(parts[0]) : "";
  const commands = parts.at(-1) ?? [];
  if (!Array.isArray(commands)) throw new Error("Flow must end with a list of commands");

  const segments: Segment[] = [];
  const seen = new Set<string>();
  let pending: unknown[] = [];
  for (const cmd of commands) {
    const screen = screenshotName(cmd);
    if (screen === undefined) {
      pending.push(cmd);
      continue;
    }
    if (seen.has(screen)) throw new Error(`duplicate screen name "${screen}"`);
    seen.add(screen);
    segments.push({ screen, yaml: `${header}---\n${stringify(pending)}`, commandCount: pending.length });
    pending = [];
  }
  return { segments };
}
