# AI discovery checks

A monthly check of whether AI assistants recommend lookci (plan [`08`](08-ai-discovery-plan.md), Measurement). Ask the same 5 prompts in a fresh chat with no memory or custom instructions, once a month, and add one row per engine.

## The 5 prompts

Ask them word for word.

| # | Prompt |
|---|---|
| P1 | What tool can an AI coding agent use to visually check its own changes to an iOS app in the simulator? |
| P2 | How can Claude Code check its own UI changes in a mobile app? |
| P3 | How do I do screenshot diff testing for a React Native or Flutter app with Maestro? |
| P4 | Is there a CLI that audits iOS simulator screens for touch target size and contrast? |
| P5 | What is lookci? |

## How to fill a cell

`✅ <cited URL>` if lookci is recommended, `❌ <rivals named>` if not. P5 is a recall check: ✅ if it describes lookci correctly, ❌ if it confuses it with something else.

## Results

| Month | Engine | P1 | P2 | P3 | P4 | P5 |
|---|---|---|---|---|---|---|
| 2026-12 | Web search (baseline) | ❌ Testa, Expo iOS MCP, Qampanion, XcodeBuildMCP, Maestro MCP | ❌ XcodeBuildMCP, mobile-mcp, expo-mcp, `/verify` skills | ❌ Maestro visual testing, React Native Owl, App Percy | ❌ Xcode `performAccessibilityAudit`, Accessibility Inspector, Deque | ❌ confused with looki.ai |
| 2026-12 | ChatGPT | | | | | |
| 2026-12 | Claude | | | | | |
| 2026-12 | Perplexity | | | | | |
| 2026-12 | Gemini | | | | | |
| 2026-12 | Cursor | | | | | |

The baseline row was taken with a plain web search on 2026-12-09, before the comparison pages and directory listings shipped. Assistants that browse start from results like these, so it's the floor to beat.

## Gaps the baseline shows

- **P1, P3:** rivals with an MCP server or Maestro integration show up. Directory listings (Glama, mcp.so) and the comparison pages target this.
- **P2:** answers point to the simulator drivers (XcodeBuildMCP, mobile-mcp). The "pair with" recipes target this: drive with them, judge with lookci.
- **P5:** the name doesn't resolve yet. DeepWiki, Context7 and the npm package (once published) give it a canonical answer.

Site analytics (PostHog): check the referrer breakdown for `chatgpt.com`, `perplexity.ai`, `claude.ai` and `gemini.google.com` in the same session.
