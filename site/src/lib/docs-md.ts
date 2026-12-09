// Markdown renderings of the docs and guides, built from the same data as the pages.
import { viewer, bars, benchEnv, benchNote, checks, commands, concerns, designChoices, determinismChips, licenses, modeNote, modes, prereqs, quickstart, rules, screenKinds, skillSummary, tools, ymlCopy } from "./docs-content";
import { guides, type Guide } from "./guides";
import { CANONICAL, INSTALL, REPO, SETUP_PROMPT, agentCommands } from "./setup";

const fence = (code: string, lang = "") => `\`\`\`${lang}\n${code}\n\`\`\``;

export const docsMd = () => `# lookci docs

> ${CANONICAL}

lookci never builds your app. It runs your Maestro flows on a pinned iOS simulator, stores a PNG and an accessibility tree per screen, and compares them with baselines a human accepted.

## Quickstart

Prerequisites: ${prereqs.join(", ")}.

${fence(quickstart, "sh")}

## CLI

${commands.map((c) => `- \`lookci ${c.cmd}${c.args ? ` ${c.args}` : ""}\`: ${c.desc}${c.tag ? ` (${c.tag})` : ""}${c.human ? " (humans only)" : ""}`).join("\n")}

Flags are per command; a stray flag fails. Exit codes: 0 success, 1 changes or findings, 2 error.

${viewer.caption}

## lookci.yml

Strict: unknown keys and typos fail with their field path. Required: version, app.ios, flows, device.ios.name.

${fence(ymlCopy, "yaml")}

## Modes

${modes.map((m) => `- **${m.name}** (${m.tag}): ${m.how}`).join("\n")}

${modeNote}

## Review checks

\`lookci review\` runs ${checks.length} deterministic checks. Severity \`suggest\` is taste: listed, never a failure.

${checks.map((c) => `- \`${c.name}\` (${c.sev}): ${c.fires}`).join("\n")}

Swarm concerns (region agents): ${concerns}.

## Determinism

${rules.map((r) => `- ${r.name}: ${r.how}`).join("\n")}

${determinismChips.join(". ")}.

## S1 benchmark

${benchEnv}

${bars.map((b) => `- ${b.title}: ${b.rows.map((r) => `${r.label} ${r.value}`).join(" vs ")}`).join("\n")}

${benchNote}

## License

${licenses.map((l) => `- ${l.name} (${l.kind}): ${l.what}`).join("\n")}

Next: MCP setup in mcp.md.
`;

export const mcpMd = () => `# lookci MCP

> ${CANONICAL}

Your agent checks its own UI. Only you accept it. Two lanes: the agent lane (agent, \`lookci mcp\`, simulator) produces a run; the human lane (you read the run, then run \`lookci accept\` or click Accept in \`lookci review --serve\`) is the only way baselines change. No MCP tool approves.

## Setup

Install: \`${INSTALL}\` (not on npm yet). Then register the server:

${agentCommands.map((a) => `- ${a.label}: \`${a.cmd}\``).join("\n")}
- Cursor, VS Code: stdio server, command \`lookci\`, args \`["mcp"]\` (one-click links on the home page).

Or give your agent this prompt:

${fence(SETUP_PROMPT)}

## Tools

${tools.map((t) => `- \`${t.name}(${t.params.join(", ")})\`${t.m2 ? " (planned)" : ""}: ${t.ret}`).join("\n")}
- accept / approve: never. Humans run \`lookci accept\`.

### screen kinds

${screenKinds.map((k) => `- \`${k.kind}\`: ${k.what}`).join("\n")}

### review checks

${checks.map((c) => `- \`${c.name}\` (${c.sev}): ${c.fires}`).join("\n")}

## Modes

${modes.map((m) => `- **${m.name}** (${m.tag}): ${m.how}`).join("\n")}

${modeNote}

### Design choices

${designChoices.what}

${designChoices.when.map(([m, w]) => `- **${m}**: ${w}`).join("\n")}

## SKILL.md

${skillSummary.map((s) => `- ${s}`).join("\n")}

Full file: ${REPO}/blob/main/skills/lookci/SKILL.md. Save it as skills/lookci/SKILL.md or paste into AGENTS.md. With more than one changed screen, use the lookci-swarm skill (concerns: ${concerns}).
`;

export const guideMd = (g: Guide) => `# ${g.title}

${g.answer}
${g.table ? `\n${[g.table.head, g.table.head.map(() => "---"), ...g.table.rows].map((r) => `| ${r.join(" | ")} |`).join("\n")}\n` : ""}
${g.sections.map((s) => `## ${s.h}\n\n${s.p ?? ""}${s.list ? s.list.map((i) => `- ${i}`).join("\n") : ""}`).join("\n\n")}
${g.sources ? `\n## Sources\n\n${g.sources.map((s) => `- [${s.label}](${s.url})`).join("\n")}\n` : ""}
## ${g.promptTitle}

${fence(g.prompt)}
`;

export const guidesMd = () => guides.map(guideMd).join("\n---\n\n");
