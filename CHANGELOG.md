# Changelog

## 0.1.0 (unreleased)

First public release. Pre-alpha: iOS simulator only.

### CLI

- `init` writes an example `lookci.yml`. `init --agents-md` adds a short lookci section to `AGENTS.md` (or an existing `CLAUDE.md`) so the repo's agent runs capture, diff and review and never accepts; it is marked, so a second run changes nothing. A plain `init` in a terminal asks before writing it.
- `capture` runs your Maestro flows on the iOS simulator and stores every `takeScreenshot` step as a screen. `--screens a,b` captures named screens; `--affected <git-ref>` captures screens mapped to files changed since a ref.
- `diff` compares each screen with its accepted baseline by pixels and by accessibility tree, and names what changed (text, ids, shifted elements). Exits 1 on any change.
- `review` writes a local HTML page with baseline, current and diff images.
- `audit` flags missing labels, touch targets under 44×44 pt, and truncated text.
- `accept` makes a run the baseline. Humans only.

### MCP server

- `lookci mcp` serves `capture`, `diff`, `screen`, `audit`, `review` and `explain_intent` over stdio for coding agents. There is no approve tool.
- `review` runs four deterministic checks: `a11y`, `copy`, `layout` and `pixel`, with screen rects.

### Determinism

- Pins the status bar, locale, appearance and Reduce Motion, and waits until two frames match before taking a screenshot (flagged `unstable` otherwise).
- Stores baselines per environment fingerprint (device, iOS, Xcode, macOS, arch) and never compares across fingerprints.
- Masks accessibility ids in both images before diffing.

### Install

- `npm i -g github:ychetra/lookci` until the npm release, then `npm i -g lookci`. Needs macOS, Xcode with an iOS simulator, Maestro, and Node ≥ 22.18.
