# Roadmap

Where lookci is going. Decisions behind each item are in [`docs/02-decision-log.md`](docs/02-decision-log.md); behaviour is in [`docs/05-spec.md`](docs/05-spec.md).

## Milestones

| | Status | What |
|---|---|---|
| **S1** | ✅ done | Capture verified on iOS 26.3 via persistent `maestro mcp`; real fixtures committed (D15) |
| **M1** | 🔄 now | This repo: CLI + MCP, < 2% false diffs over 50 runs ([#1](https://github.com/ychetra/lookci/issues/1)), first release ([#2](https://github.com/ychetra/lookci/issues/2)), 3 demo videos |
| **v2.1** | 🔄 preview | Android: capture, determinism and the Android checks are built behind `--platform android` ([`docs/09`](docs/09-spike-s2-android.md)); not yet called supported |
| **M2** | later | Hosted review portal + GitHub check (source-available, FSL, separate repo) |

## Help wanted

Each issue names the files to change and the test to write. Comment on one to claim it.

| Area | Issues |
|---|---|
| Start here | [#33](https://github.com/ychetra/lookci/issues/33) all-or-nothing verdicts · [#34](https://github.com/ychetra/lookci/issues/34) dp in Android audit text · [#38](https://github.com/ychetra/lookci/issues/38) native example flows |
| Capture | [#35](https://github.com/ychetra/lookci/issues/35) follow `runFlow` files · [#36](https://github.com/ychetra/lookci/issues/36) cross-process lock |
| Review | [#37](https://github.com/ychetra/lookci/issues/37) verdict cache with masks |
| Android | [#39](https://github.com/ychetra/lookci/issues/39) 3-button navigation inset |
| Accessibility | [#40](https://github.com/ychetra/lookci/issues/40) contrast over images · [#41](https://github.com/ychetra/lookci/issues/41) edge targets and partial insets |

All open items: [`good first issue`](https://github.com/ychetra/lookci/labels/good%20first%20issue) · [`help wanted`](https://github.com/ychetra/lookci/labels/help%20wanted). Ideas and questions go in [Discussions](https://github.com/ychetra/lookci/discussions).

## Not planned

- **An `accept` tool for agents.** Only a human changes baselines: `lookci accept`, or Accept in `lookci review --serve` (D3, D11, D27).
- **Building your app.** lookci takes a built `.app` / `.apk`; your build tool stays yours.
