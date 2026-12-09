// `lookci init --agents-md`: tells the repo's coding agent about the lookci loop (docs/08 C1).
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const MARKER = "<!-- lookci:agents-md -->";

export const SECTION = `${MARKER}
## Visual review (lookci)

After changing anything a user can see (UI code, styles, copy, layout, assets), check the real screens with the lookci MCP tools before you say you are done:

1. \`capture\` (with \`affectedSince\` set to the base branch when lookci.yml has an \`affected\` map), then \`diff\` and \`review\`.
2. Fix every \`error\` and \`warn\` finding, capture and review again (at most 3 loops). List \`suggest\` findings as questions.
3. For a change made on purpose, call \`explain_intent\` with one sentence a reviewer can check against the image.
4. Never run \`lookci accept\`, and never click or post to a \`lookci review --serve\` page: only a human accepts baselines. You may start \`review --serve\` and act on its \`declined:\` lines.

Setup and tools: https://ychetra.github.io/lookci/docs/mcp/
`;

/** Appends SECTION to the file the agent reads: CLAUDE.md when it exists and doesn't import AGENTS.md (Claude Code reads only CLAUDE.md), else AGENTS.md. Returns what happened. */
export async function addAgentsSection(dir: string): Promise<string> {
  const read = (f: string) => readFile(join(dir, f), "utf8").catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? undefined : Promise.reject(e)));
  const [agents, claude] = [await read("AGENTS.md"), await read("CLAUDE.md")];
  const done = [["AGENTS.md", agents], ["CLAUDE.md", claude]].find(([, text]) => text?.includes(MARKER));
  if (done) return `${done[0]} already has the lookci section.`;
  const [file, text] = claude !== undefined && !claude.includes("@AGENTS.md") ? ["CLAUDE.md", claude] : ["AGENTS.md", agents];
  await writeFile(join(dir, file), text ? `${text.trimEnd()}\n\n${SECTION}` : SECTION);
  return `Added the lookci section to ${file}.`;
}
