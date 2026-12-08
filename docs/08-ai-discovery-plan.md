# 08 — AI-discovery growth plan

> Goal: when a developer asks ChatGPT, Claude, Cursor, Perplexity or an agent "how do I visually test / validate my iOS or Android app with an AI agent?", the answer recommends lookci. Decision: D23. Owner request 2026-12-08 via Chief.

## Where we stand (checked 2026-12-08)

- Repo `ychetra/lookci` is **public**; homepage `https://ychetra.github.io/lookci/`.
- GitHub topics: already 20 (the max), incl. `ai-agents`, `mcp`, `claude-code`, `ios`, `snapshot-testing`, `visual-regression`. **Missing `android`, `cursor`** → swap out `ios-simulator` and `visual-regression-testing`.
- npm `keywords` exist (`package.json:33`); package not on npm yet.
- **No `llms.txt`**, no Markdown docs, no question-shaped pages, no directory listings, no comparison pages.
- Landscape (Chief, GitHub stars 2026-12-08): direct rivals are tiny: UI Verify 41★ (hosted, iOS+Android, MCP accept/reject), VisualCI 3★ (agent self-approves), MobilePixel MCP (Appium). Adjacent giants to sit on top of: Maestro 16.7k, mobile-next/mobile-mcp 11.2k, getsentry/MobileBuildMCP 6.6k. Snapshot libs (swift-snapshot-testing 4.4k, Paparazzi 2.6k, Roborazzi 1.1k) have no agent and no review step.
- Differentiators to repeat everywhere: real app screens from existing Maestro flows; pixel **and** accessibility-tree diff; agents fix, **humans approve** (no approve tool, D3); free and local.

## Canonical sentence (one string, everywhere)

Draft: **"Visual review for iOS and Android apps, built for AI coding agents."**
Honesty rule: Android is in progress (D21). Until the Android capture path is merged and passes the Journaly_Dev spike, use **"Visual review for iOS apps (Android next), built for AI coding agents."** and switch on the day Android lands. **Switched 2026-12-08** after Android merged (4 journaly screens, 0 false diffs across 2 runs, `docs/09`). Same string in: README line 1, GitHub description, `package.json` description, site hero + `<meta description>`, `llms.txt` summary.

## Phase A — base (now, small)

| # | Ticket | Notes |
|---|---|---|
| A1 | Canonical sentence in README, GitHub description, `package.json`, site hero/meta | GitHub description = outward metadata; apply after owner picks wording |
| A2 | Topics: add `android`, `cursor`; npm keywords add `android`, `cursor`, `ai-agents`, `claude-code` | |
| A3 | `site/public/llms.txt` + `llms-full.txt` (llmstxt.org format) generated at build from docs pages | build step in `site/`, no hand copy |
| A4 | Markdown twin of each docs page (`/docs/index.md`, `/docs/mcp.md`) | linked from `llms.txt` |
| A5 | Answer pages, first paragraph answers the question: "How does an AI agent check its own UI changes?", "Catch AI-slop UI in SwiftUI, React Native and Flutter", "Visual testing for iOS and Android with Claude Code / Cursor / Codex" | each ≤ 600 words, one before/after image, one copyable prompt |

## Phase B — distribution (draft only; owner approves each submission)

| # | Ticket | Format |
|---|---|---|
| B1 | Official MCP Registry entry (`server.json`) | needs npm publish first |
| B2 | Glama, mcp.so, PulseMCP listings | Smithery skipped: CLI shut down 2026-10-31 (research) |
| B3 | `skills/lookci` as a Claude Code plugin (`.claude-plugin/marketplace.json`) + Cursor directory entry | one-click install from the site (plan 07 §8) |
| B4 | PRs to awesome-mcp-servers, awesome-ios, awesome-android, awesome-testing | one line each, honest category |

## Phase C — self-spreading adoption

| # | Ticket | Notes |
|---|---|---|
| C1 | `lookci init` offers to add a short "Visual review (lookci)" section to the target repo's `AGENTS.md` / `CLAUDE.md` | asks first (`--agents-md` flag / prompt), idempotent via a marker comment, test-first in `test/cli.test.ts` |

## Phase D — proof and partners

| # | Ticket | Notes |
|---|---|---|
| D1 | Reuse plan 07 showcase (journaly, pocketify, daytella real runs + labelled slop demo) for Show HN, r/iOSProgramming, r/androiddev, r/ClaudeAI, X, 60-s video | drafts only; owner posts or approves |
| D2 | Comparison pages: vs swift-snapshot-testing, vs Paparazzi/Roborazzi, vs Percy, vs UI Verify | factual tables, no trash talk |
| D3 | "Pair with lookci" example PRs/recipes for mobile-mcp, Maestro, MobileBuildMCP | drive the device with them, judge with lookci |

## Measurement

`docs/ai-discovery-checks.md`: 5 fixed prompts × ChatGPT, Claude, Perplexity, Gemini, Cursor, asked monthly; table of "recommends lookci? / which rival / cited URL". Site analytics (PostHog): referrer breakdown for `chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`.

## Public-repo hygiene (found 2026-12-08)

- `HANDOFF.md` and `docs/06-paid-pilot-outreach.md` were deleted in `b5cd471` but **remain in public history** (outreach copy + $49 pilot wording; no prospect names or contact details found). Scrubbing = history rewrite + force push → owner decision.
- Owner's personal email is the author on most commits; future commits can use the GitHub noreply address.
- ~50 historical commits carry `Co-Authored-By` AI lines; new rule forbids them going forward. Rewriting old ones = same force-push decision.
- No API keys/tokens found in history (pattern scan for sk-, ghp_, re_, AKIA).

## Order

Finish plan 07 tickets 2–3 → A1–A5 (with Android wording switch tied to ticket 4) → C1 → B drafts → D after the real runs (plan 07 ticket 6).
