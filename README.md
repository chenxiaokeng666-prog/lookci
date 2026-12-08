# lookci

**Deterministic visual review for real mobile app screens. Runs on your Mac, any stack. Your coding agent checks every screen before you do.**

> **Status: pre-alpha.** The diff engine, store, CLI, MCP server, and real-simulator capture (Spike S1, [`docs/04`](docs/04-spike-s1-a11y-capture.md)) are built and verified end-to-end on iOS 26.3 + Maestro 2.13.0. Not on npm yet; install from GitHub with `npm i -g github:ychetra/lookci`.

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
lookci capture         # run flows, store screens in .lookci/
lookci accept          # first run: accept as baseline
# … change UI …
lookci capture && lookci diff   # exit 1 when anything changed
lookci review          # local HTML page with baseline / current / diff
```

| Command | Does |
|---|---|
| `capture [--screens a,b] [--affected <ref>]` | capture all screens, named ones, or those mapped to files changed since a git ref |
| `diff [--run <id>]` | text report; exit 1 on any change |
| `review [--run <id>]` | `review.html` in the run folder |
| `audit [--run <id>]` | missing labels, targets under 44×44 pt, truncated text |
| `accept [--run <id>] [--screen a,b]` | make a run the baseline (humans only) |
| `mcp` | MCP server on stdio |

See [`examples/lookci.yml`](examples/lookci.yml) for every config field.

## Use with coding agents

Claude Code:

```sh
claude mcp add lookci -- lookci mcp
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.lookci]
command = "lookci"
args = ["mcp"]
```

Then give your agent the loop in [`skills/lookci/SKILL.md`](skills/lookci/SKILL.md) (as a skill, or pasted into `AGENTS.md`).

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

| | |
|---|---|
| **S1** | ✅ verified capture on iOS 26.3 via persistent `maestro mcp`; real fixtures committed (D15) |
| **M1** | this repo: CLI + MCP, < 2% false diffs over 50 runs, 3 demo videos |
| **M2** | hosted review portal + GitHub check (source-available, FSL) |
| **v2.1** | Android |

## Develop

```sh
npm test && npm run typecheck && npm run build
```

Read [`AGENTS.md`](AGENTS.md) first; decisions are in [`docs/02-decision-log.md`](docs/02-decision-log.md).

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

CLI, capture, diff engine and MCP server: [Apache-2.0](LICENSE). The future review portal will be source-available under FSL-1.1-ALv2 in its own repo.
