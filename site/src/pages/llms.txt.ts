import type { APIRoute } from "astro";
import { guides } from "../lib/guides";
import { CANONICAL, INSTALL, REPO } from "../lib/setup";
import { withBase } from "../lib/url";

export const GET: APIRoute = ({ site }) => {
  const u = (p: string) => new URL(withBase(p), site).href;
  const body = `# lookci

> ${CANONICAL}

lookci captures real iOS app screens from your Maestro flows, compares pixels and the accessibility tree with baselines a human accepted, runs 11 deterministic checks, and exposes it all to coding agents over MCP. There is no approve tool: only a human runs \`lookci accept\`. Free and local (Apache-2.0). Install: \`${INSTALL}\`.

## Docs

- [Docs](${u("/docs/index.md")}): quickstart, CLI, lookci.yml, modes, review checks, determinism
- [MCP](${u("/docs/mcp.md")}): setup for Claude Code, Codex, Antigravity, Cursor and VS Code; tools, screen kinds, modes and design choices

## Guides

${guides.map((g) => `- [${g.title}](${u(`/guides/${g.slug}.md`)}): ${g.description}`).join("\n")}

## Optional

- [Full text of all of the above](${u("/llms-full.txt")})
- [Source and issues](${REPO})
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
