// Docs facts in one place: the /docs pages render them and the Markdown twins and llms.txt are generated from them.
import { INSTALL } from "./setup";

export const quickstart = `${INSTALL}

cd ~/your-app
lookci init        # writes lookci.yml
# Set app.ios to your simulator build and flows to your Maestro files.
lookci capture     # every takeScreenshot: <name> is a screen
lookci accept      # you set the first baseline
# … change UI …
lookci capture && lookci diff
lookci review      # findings + local diff viewer (review.html)`;

export const prereqs = ["macOS + Xcode simulator", "Node ≥ 22.18", "Maestro 2.x", "Java 17+"];

// The review.html viewer shown under the CLI list (site/public/screens/review-viewer.png).
export const viewer = {
  alt: "lookci review: screen list grouped by status, baseline and current side by side with changed pixels in red and a change gutter between them, and the semantic change list on the right",
  caption: "review.html: screens grouped by status, baseline and current side by side with a change gutter, and the semantic change list. Press ? for the keys.",
};
export const commands: { cmd: string; args: string; desc: string; tag?: string; human?: boolean }[] = [
  { cmd: "init", args: "[--agents-md]", desc: "Write an example lookci.yml; --agents-md adds the lookci loop to AGENTS.md or CLAUDE.md" },
  { cmd: "capture", args: "[--screens a,b] [--affected <ref>]", desc: "Run flows, store PNG + a11y tree" },
  { cmd: "diff", args: "[--run <id>] [--json]", desc: "Compare with baselines", tag: "exit 1 on change" },
  { cmd: "review", args: "[--run <id>] [--screens a,b] [--check <names>] [--serve]", desc: "Run the 11 checks, write review.html: a local diff viewer with the change list. --serve opens it on localhost so you accept or decline each screen there" },
  { cmd: "audit", args: "[--run <id>] [--json]", desc: "Labels, 44×44 pt targets, truncated text", tag: "exit 1 on finding" },
  { cmd: "accept", args: "[--run <id>] [--screen a,b]", desc: "Promote a run to baseline", human: true },
  { cmd: "mcp", args: "", desc: "MCP server on stdio for agents" },
];

// [key, value, comment, required]
export const yml: [string, string, string, boolean][] = [
  ["version:", " 1", "", true],
  ["app:", "", "", true],
  ["  ios:", " build/…/MyApp.app", "your CI's simulator build", true],
  ["flows:", " .maestro/", "file or folder of flows", true],
  ["device:", "", "", true],
  ["  ios:", "", "", true],
  ["    name:", " iPhone 16", "exact simctl name", true],
  ["    runtime:", " iOS 26.3", "default: newest installed", false],
  ["mode:", " yolo", "yolo | review", false],
  ["style:", "", "", false],
  ["  allow:", " [emoji-icon]", "brand choices review skips", false],
  ["determinism:", "", "", false],
  ["  locale:", " en_US", "", false],
  ["  appearance:", " [light, dark]", "dark → <name>@dark", false],
  ["  reduceMotion:", " true", "", false],
  ["  masks:", " [last-synced]", "a11y ids painted out", false],
  ["  tolerance:", " 0", "0 – 0.1 of pixels", false],
  ["affected:", "", "for capture --affected", false],
  ['  "src/screens/Settings/**":', " [settings]", "", false],
];
export const ymlCopy = yml.map(([k, v, c]) => `${k}${v}${c ? `  # ${c}` : ""}`).join("\n");

export const modes = [
  { name: "YOLO", tag: "default", how: "Prints one numbered task list (#1…n per screen), implements every fix, recaptures and re-reviews, up to 3 loops. Ends with one summary per screen: fixed #1 #2, left #3." },
  { name: "Review", tag: "mode: review", how: "Walks one screen at a time: annotated image, you pick which #n to fix, then the after image." },
];
export const modeNote =
  "Set mode in lookci.yml or pass it to the swarm skill. In both modes the agent never moves a baseline and ends by telling you to run lookci accept. Taste findings (severity suggest) never block and are not auto-fixed; put brand choices in style.allow.";

// D24, mirrored from skills/lookci/SKILL.md "Design choices".
export const designChoices = {
  what: "When a fix has more than one reasonable answer (layout, spacing, colour, component, copy tone, any suggest item), the agent never picks silently. It writes one self-contained HTML file with 2–4 options labelled A–D in plain HTML and inline CSS, a one-line trade-off under each, shows it, and asks which to use. It implements only your pick, then continues.",
  when: [
    ["Review mode", "asks per screen, as it walks each one."],
    ["YOLO", "fixes the unambiguous items first, then asks about every design choice in one round at the end."],
  ] as [string, string][],
};

export type Status = "verified" | "built" | "next";
export const rules: { n: string; name: string; how: string; status: Status }[] = [
  { n: "01", name: "Status bar", how: "--time 9:41", status: "verified" },
  { n: "02", name: "Locale · appearance", how: "simctl ui appearance", status: "verified" },
  { n: "03", name: "Reduce Motion", how: "ReduceMotionEnabled", status: "verified" },
  { n: "04", name: "Keyboard", how: "hideKeyboard lint", status: "next" },
  { n: "05", name: "Settle", how: "250 ms · 2 equal frames", status: "built" },
  { n: "06", name: "Fingerprint", how: "sha256 → 12-char id", status: "built" },
  { n: "07", name: "Masks", how: "a11y id → rect", status: "built" },
  { n: "08", name: "3-sample", how: "flaky ≠ changed", status: "next" },
];
export const statusLabel: Record<Status, string> = { verified: "Verified S1", built: "Built", next: "M1.1" };
export const determinismChips = ["Gate: < 2% false diffs over 50 runs", "Timezone = host Mac (no simulator switch)"];

export const bars = [
  { title: "5 screens + 5 hierarchy dumps", rows: [{ label: "maestro mcp", value: "35.2 s", pct: 79.8, win: true }, { label: "maestro test", value: "44.1 s", pct: 100, win: false }] },
  { title: "One hierarchy dump", rows: [{ label: "inspect_screen", value: "121–147 ms", pct: 1.1, win: true }, { label: "CLI subprocess", value: "13.2 s", pct: 100, win: false }] },
];
export const benchEnv = "macOS 26.3 · Xcode 26.2 · iOS 26.3 · Maestro 2.13.0";
export const benchNote = "End-to-end 5-screen diff: 0 changed pixels, 0 semantic diffs (D15).";

export const licenses = [
  { name: "Apache-2.0", kind: "Open source", what: "CLI · capture · diff engine · MCP", cls: "lic-a" },
  { name: "FSL-1.1-ALv2", kind: "Source-available · planned", what: "Review portal, self-host OK · Apache after 2 yrs", cls: "lic-b" },
  { name: "Commercial", kind: "Closed", what: "Managed Mac runners · SSO", cls: "lic-c" },
];

// The 11 checks `review` runs (docs/05-spec.md §3.5). `suggest` is taste and never a failure.
export const checks: { name: string; sev: string; fires: string }[] = [
  { name: "a11y", sev: "error / warn", fires: "missing label, target under 44 pt, truncated text" },
  { name: "copy", sev: "warn", fires: "the same text stacked twice" },
  { name: "layout", sev: "warn", fires: "a left edge 2–8 pt off its siblings" },
  { name: "pixel", sev: "info / warn", fires: "changed regions vs the baseline" },
  { name: "insets", sev: "warn", fires: "content inside the status bar or home-indicator band" },
  { name: "clipped", sev: "warn", fires: "a leaf cut off by its parent or the screen edge" },
  { name: "overlap", sev: "warn", fires: "sibling controls whose frames intersect" },
  { name: "contrast", sev: "warn", fires: "text under 4.5:1 (3:1 for large text), sampled from pixels" },
  { name: "emoji-icon", sev: "suggest", fires: "a label that is only an emoji" },
  { name: "placeholder-copy", sev: "warn", fires: "Lorem ipsum, John Doe, TODO, stub emails, undefined" },
  { name: "vague-error", sev: "suggest", fires: "“Something went wrong”, bare “Error”" },
];
export const concerns = "top, bottom, overflow, pixel, slop";

export const screenKinds = [
  { kind: "current", what: "the run's PNG" },
  { kind: "baseline", what: "the accepted PNG" },
  { kind: "diff", what: "changed pixels in red" },
  { kind: "a11y", what: "the accessibility tree as JSON" },
  { kind: "annotated", what: "current PNG, each review finding boxed and numbered in review's order" },
  { kind: "compare", what: "baseline | arrow | current; findings on the baseline, green checks where fixed (needs a baseline)" },
];

export const loopTools = ["capture", "diff", "screen", "audit", "review", "explain_intent"];

export const tools: { name: string; params: string[]; ret: string; m2?: boolean }[] = [
  { name: "capture", params: ["screens?: string[]", "affectedSince?: git-ref"], ret: "run id + settle status per screen" },
  { name: "diff", params: ["runId?"], ret: "text: CHANGED · unchanged · NEW · MISSING, with ~ - + ↕ lines" },
  { name: "screen", params: ["screen", "kind: current | baseline | diff | a11y | annotated | compare", "runId?"], ret: "a PNG, or the a11y tree as JSON" },
  { name: "audit", params: ["runId?"], ret: "missing label · target < 44 pt · truncated text" },
  { name: "review", params: ["runId?", "screens?: string[]", "checks?: string[] (11)", "verdicts?: {screen, concern, note}[]"], ret: "one line per finding: screen, severity, check, rect in pt, note; saved verdicts as cached lines" },
  { name: "explain_intent", params: ["screen", "note", "runId?"], ret: "ack; note shown to the reviewer" },
  { name: "pr_status", params: ["pr: number"], ret: "portal check state + comments", m2: true },
];

export const skillSummary = [
  "capture, then diff; decide intended or regression per changed screen",
  "regression: fix the code and capture again; intended: explain_intent with one checkable sentence",
  "review, fix what your change caused, then report the run id and tell the human to run lookci accept",
];
