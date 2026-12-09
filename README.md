<div align="center">

# lookci

**Visual review for iOS and Android apps, built for AI coding agents.**

Pixel + accessibility-tree diffs from the Maestro flows you already have. Claude Code, Codex and any MCP client check every screen before you do.

[![CI](https://github.com/ychetra/lookci/actions/workflows/ci.yml/badge.svg)](https://github.com/ychetra/lookci/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE) [![MCP server](https://img.shields.io/badge/MCP-server-111111.svg)](#use-with-coding-agents) [![Platforms: iOS and Android](https://img.shields.io/badge/platforms-iOS%20%7C%20Android-lightgrey.svg)](#how-it-stays-deterministic) [![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/ychetra/lookci) [![Good first issues](https://img.shields.io/github/issues/ychetra/lookci/good%20first%20issue?label=good%20first%20issues&color=7057ff)](https://github.com/ychetra/lookci/labels/good%20first%20issue)

[Website](https://ychetra.github.io/lookci/) · [Docs](https://ychetra.github.io/lookci/docs/) · [MCP setup](https://ychetra.github.io/lookci/docs/mcp/) · [Discussions](https://github.com/ychetra/lookci/discussions)

<img src="docs/assets/swarm-review.gif" alt="The lookci agent swarm reviewing a staged paywall screen: 11 checks find 9 issues (truncated title, placeholder name, clipped text, overlapping Skip button, low-contrast fine print, small tap target, home-indicator inset, emoji icon, gradient suggestion); agents fix them one by one and the clean screen reviews to 0 findings" width="628">

</div>

> **Status: pre-alpha.** The diff engine, store, CLI, MCP server, and real-simulator capture (Spike S1, [`docs/04`](docs/04-spike-s1-a11y-capture.md)) are built and verified end-to-end on iOS 26.3 + Maestro 2.13.0. Not on npm yet; install from GitHub with `npm i -g github:ychetra/lookci`.

## See it catch a regression

A real run on a Flutter app (Pocketify) in the iOS Simulator. A button label changed from "Let's go" to "Let's start". lookci marks the screen CHANGED and names the exact text change; the other three screens stay unchanged. In a 50-run stability check on the same four screens, it reported [0 false diffs out of 200](https://github.com/ychetra/lookci/issues/1#issuecomment-7509278034).

<img src="docs/assets/demo-regression.gif" alt="Baseline, changed build and diff of the Pocketify welcome screen: the button text changed from Let's go to Let's start, and lookci reports hello CHANGED, pixels 0.10%, 1 semantic change" width="760">

## Why lookci

- **Works with any stack.** SwiftUI, UIKit, React Native, Expo, Flutter: if it runs in the iOS Simulator or an Android emulator and Maestro can drive it, lookci can diff it. No test code in your app. Example flows: [React Native / Expo](examples/flows/react-native.yaml), [Flutter](examples/flows/flutter.yaml).
- **Says *what* changed, not just "pixels differ".** The accessibility tree diff reports renamed buttons, removed text and shifted elements.
- **Low-flake by design.** Pinned status bar, locale, appearance and Reduce Motion, settle detection, masks, and baselines kept per device fingerprint.
- **Agent-native.** An MCP server and a ready-made skill let coding agents capture, diff and explain UI changes. Only humans accept baselines.
- **Local and free.** Runs on your Mac. No account, no upload, Apache-2.0.

## What it does

1. Runs the **Maestro flows you already have** on the iOS simulator. Every `takeScreenshot: <name>` step is a screen.
2. Pins what makes screenshots flaky: status bar, locale, appearance, Reduce Motion, and waits until the screen stops moving.
3. Compares each screen with the last one a human accepted, by **pixels and by accessibility tree**, so the report says *what* changed:

```
settings  CHANGED  pixels 3.20%  (2 semantic)
  ~ button "Save" → "Submit"  [id save]
  - text "Last synced 2m ago"
  ↕ 6 elements shifted (0, +44)
profile   unchanged
onboarding-2  NEW (no baseline)
```

4. Gives coding agents the same loop over **MCP**: `capture`, `diff`, `screen`, `audit`, `review`, `explain_intent`. There is no approve tool: an agent explains, a human accepts.

lookci never builds your app. Point it at the `.app` your CI or Xcode already produces.

## Quickstart

Needs macOS, Xcode with an iOS simulator, [Maestro](https://docs.maestro.dev), Node ≥ 22.18.

```sh
npm i -g github:ychetra/lookci   # builds on install; npm release soon

cd ~/your-app
lookci init            # writes lookci.yml; set app, flows, device
                       # --agents-md also tells your agent the review loop
lookci capture         # run flows, store screens in .lookci/
lookci accept          # first run: accept as baseline
# … change UI …
lookci capture && lookci diff   # exit 1 when anything changed
lookci review          # local diff viewer: baseline | changes, swipe, change list
```

<img src="docs/assets/review-viewer.png" alt="lookci review: screen list grouped by status, baseline and current side by side with changed pixels in red and a change gutter between them, and the semantic change list on the right" width="720">

`lookci review` writes one offline HTML file: changed screens first, changed pixels in red, `s` for a swipe slider, hover a change to frame it. Accepting stays a terminal command.

| Command | Does |
|---|---|
| `capture [--screens a,b] [--affected <ref>]` | capture all screens, named ones, or those mapped to files changed since a git ref |
| `diff [--run <id>] [--json]` | compare with baselines; text by default or JSON with `--json`; exit 1 on any change |
| `review [--run <id>] [--screens a,b] [--check a11y,copy,layout,pixel,insets,clipped,overlap,contrast,emoji-icon,placeholder-copy,vague-error]` | print findings (with cached swarm verdicts) and write `review.html` in the run folder |
| `audit [--run <id>] [--json]` | check for missing labels, small targets and truncated text; output text or JSON ([rules](docs/audit.md)) |
| `accept [--run <id>] [--screen a,b]` | make a run the baseline (humans only); across a matrix batch it is all or nothing, and in a `dark` variant run `home@dark` means `home` |
| `mcp` | MCP server on stdio |

**Exit codes:** `0` means success (no changes or findings for `diff` or `audit`), `1` means changes or findings, and `2` means an error.

See [`examples/lookci.yml`](examples/lookci.yml) for every config field, and [`examples/github-actions.yml`](examples/github-actions.yml) for a CI workflow on a macOS runner.

`diff --json` prints the `runId` and a `results` array in screen-name order.
Each result includes the `screen`, its `status`, and semantic `changes`.
`pixelPercent` is the percentage of changed pixels and is omitted for new or missing screens.

## Use with coding agents

Claude Code (plugin: MCP server + both skills in one step):

```sh
/plugin install lookci --marketplace ychetra/lookci
```

Or add only the MCP server:

```sh
claude mcp add --scope user lookci -- lookci mcp   # Claude Code
codex mcp add lookci -- lookci mcp                 # Codex
agy mcp add lookci -- lookci mcp                   # Antigravity
```

Then give your agent the loop in [`skills/lookci/SKILL.md`](skills/lookci/SKILL.md) (as a skill, or pasted into `AGENTS.md`). For several changed screens, [`skills/lookci-swarm/SKILL.md`](skills/lookci-swarm/SKILL.md) fans review out to at most three subagents (five for six or more changed screens) on a cheap model, and caches their verdicts so a screen whose pixels, tree and baseline are unchanged is reviewed once (screens with masked live regions are always re-reviewed).

## How it stays deterministic

| Rule | How |
|---|---|
| Status bar | `simctl status_bar override` (9:41, full battery, Wi-Fi) |
| Locale, appearance | `simctl` defaults + `ui appearance`; `[light, dark]` captures both |
| Animations | Reduce Motion on; flows add `waitForAnimationToEnd` |
| Settle | screenshot every 250 ms until two frames match (max 8), else flagged `unstable` |
| Environment | baselines are stored per fingerprint (device, iOS, Xcode, macOS, arch); never compared across |
| Masks | accessibility ids painted out in both images before diffing |

Full rules and status: [`docs/05-spec.md`](docs/05-spec.md) §2.

## Roadmap

Details and open issues: [`ROADMAP.md`](ROADMAP.md).

| | |
|---|---|
| **S1** | ✅ verified capture on iOS 26.3 via persistent `maestro mcp`; real fixtures committed (D15) |
| **M1** | this repo: CLI + MCP, < 2% false diffs over 50 runs, 3 demo videos |
| **M2** | hosted review portal + GitHub check (source-available, FSL) |
| **v2.1** | Android: capture, determinism and the Android checks are built behind `--platform android` ([`docs/09`](docs/09-spike-s2-android.md)); not yet called supported |

## Develop

```sh
npm test && npm run typecheck && npm run build
```

Read [`AGENTS.md`](AGENTS.md) first; decisions are in [`docs/02-decision-log.md`](docs/02-decision-log.md).

## Contributing

Issues and pull requests are welcome. Start with a [good first issue](https://github.com/ychetra/lookci/labels/good%20first%20issue), ask questions in [Discussions](https://github.com/ychetra/lookci/discussions), and read [`CONTRIBUTING.md`](CONTRIBUTING.md).

### Contributors

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<table><tr>
<td align="center"><a href="https://github.com/ychetra"><img src="https://avatars.githubusercontent.com/ychetra?s=64" width="64" alt=""/><br/><sub>ychetra</sub></a></td>
<td align="center"><a href="https://github.com/miafratu67-lab"><img src="https://avatars.githubusercontent.com/miafratu67-lab?s=64" width="64" alt=""/><br/><sub>miafratu67-lab</sub></a></td>
<td align="center"><a href="https://github.com/chenxiaokeng666-prog"><img src="https://avatars.githubusercontent.com/chenxiaokeng666-prog?s=64" width="64" alt=""/><br/><sub>chenxiaokeng666-prog</sub></a></td>
</tr></table>
<!-- ALL-CONTRIBUTORS-LIST:END -->

If lookci saves you a broken screen, a ⭐ helps other mobile developers find it.

## License

CLI, capture, diff engine and MCP server: [Apache-2.0](LICENSE). The future review portal will be source-available under FSL-1.1-ALv2 in its own repo.
