// One source for every install string on the site: hero, setup section, docs, guides, llms.txt.
export const CANONICAL = "Visual review for iOS apps (Android next), built for AI coding agents.";
export const INSTALL = "npm i -g github:ychetra/lookci";
export const REPO = "https://github.com/ychetra/lookci";
export const DESIGN_PARTNER_ISSUE = `${REPO}/issues/new?title=Design%20partner`;

const mcpServer = { command: "lookci", args: ["mcp"] };

export const agentCommands = [
  { id: "claude", label: "Claude Code", icon: "claude", cmd: "claude mcp add --scope user lookci -- lookci mcp" },
  { id: "codex", label: "Codex", icon: "openai", cmd: "codex mcp add lookci -- lookci mcp" },
  { id: "agy", label: "Antigravity", icon: "gemini", cmd: "agy mcp add lookci -- lookci mcp" },
] as const;

export const cursorDeeplink = `cursor://anysphere.cursor-deeplink/mcp/install?name=lookci&config=${encodeURIComponent(btoa(JSON.stringify(mcpServer)))}`;
export const vscodeDeeplink = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "lookci", ...mcpServer }))}`;

export const SETUP_PROMPT = `Set up lookci, visual review for iOS apps, in this repo.

1. Install it: ${INSTALL}
   Needs macOS with an Xcode simulator, Node 22.18+, Maestro 2.x and Java 17+.
2. Add its MCP server for yourself, using the line for your agent:
   Claude Code: claude mcp add --scope user lookci -- lookci mcp
   Codex: codex mcp add lookci -- lookci mcp
   Antigravity: agy mcp add lookci -- lookci mcp
   Any other client: a stdio server with command "lookci" and args ["mcp"].
3. Run lookci init. In lookci.yml set app.ios to my simulator build and flows to my Maestro folder.
4. Copy skills/lookci/SKILL.md from ${REPO} into this repo's agent skills folder so you follow the loop.
5. Run lookci capture, then lookci review. Fix the findings your code caused, capture again, and tell me what changed.
6. Never run lookci accept. Only I move baselines: when done, tell me to review the run and run it myself.`;

// Public by design (a write-only project key); the same key the analytics snippet in BaseLayout uses.
export const POSTHOG_KEY = "phc_tH7mn8PZYUnudyqyU4DwsMtJxfY2uGASg5ENeHrEzCTc";
export const POSTHOG_HOST = "https://eu.i.posthog.com";
