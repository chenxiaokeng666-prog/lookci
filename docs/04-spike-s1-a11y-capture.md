# 04 — Spike S1: Accessibility tree at the screenshot instant

> Time box: **1 day.** Blocks: final shape of D10 capture + the hierarchy adapter. Does **not** block the diff engine (it works on a normalized tree, see `05-spec.md` §3).

## Question

When a Maestro flow reaches `takeScreenshot: <name>`, how does lookci get the **PNG and the accessibility tree of the same frame**, after the screen has settled?

Known (docs): `takeScreenshot` writes a PNG into the flow's artifact bundle. Not found in docs: any mid-flow hierarchy export. https://docs.maestro.dev/api-reference/commands/takescreenshot

## Options

| | Option | Cost | Risk |
|---|---|---|---|
| **A** | **Segment the flow.** lookci splits each flow at its `takeScreenshot` steps, runs `maestro test <segment>` per segment, then itself: settles (2 equal frames via `simctl io screenshot`), dumps `maestro hierarchy`, keeps the PNG. | Driver restart per segment (est. 3–8 s each) | Segments that rely on state Maestro resets between runs |
| B | Maestro as a library (JVM): run commands through `maestro-client`, call `viewHierarchy()` after each `TakeScreenshotCommand`. | Kotlin wrapper + JVM in the toolchain | Internal API churn |
| C | Own XCUITest runner dumping `XCUIApplication().debugDescription` / snapshot (what idb / agent-device do). | Xcode project to maintain | iOS-only; Android needs its own |

**Start with A** (already implemented in `src/flow.ts` + `src/capture.ts`). Move to B only if A fails a pass bar below.

## Procedure (on journaly, owner's Mac Mini)

1. `brew install mobile-dev-inc/tap/maestro` (or the current official install), Xcode + one iOS runtime.
2. Build journaly `.app` for the simulator with its existing build command (D2: lookci never builds).
3. Add 5 `takeScreenshot` steps to one existing flow (or write one if journaly has none), each preceded by `waitForAnimationToEnd`.
4. `lookci capture` twice, then `lookci diff`.
5. Record: per-segment wall time, raw `maestro hierarchy` JSON for 2 screens (commit as `test/fixtures/maestro-hierarchy-*.json`), any segment that broke.

## Verify during the spike (results — Maestro 2.13.0, Xcode 26.2, iOS 26.3 Simulator)

- [x] Maestro device flag name: `maestro --device <udid> …` (alias `--udid`) confirmed. Note: Homebrew `openjdk@17` is keg-only, so `JAVA_HOME` must be set.
- [x] `maestro hierarchy` prints JSON on iOS (168 KB, **25.3 s** cold / **13.2 s** warm with `--no-reinstall-driver`), **and** `maestro mcp` (`inspect_screen`) returns compact JSON (6–7 KB, **121–147 ms**!) with `{ ui_schema, elements }`. **Important finding:** Maestro 2.13.0 omits `clickable` and `elementType` on iOS (only emits `hint`/`hintText` on text fields and `val`/`value` on switches/scrollbars).
- [x] App state survives between segment runs (`run` over `maestro mcp`): verified **5/5 segments** on both iOS Settings and `LookciDemo.app` without relaunching.
- [x] `defaults write -g AppleLanguages/AppleLocale` via `simctl spawn` takes effect after app relaunch: verified (`Personalise` en_GB → `Personalize` en_US in Settings → Accessibility).
- [x] `defaults write com.apple.Accessibility ReduceMotionEnabled` via `simctl spawn` takes effect: verified (`Reduce Motion` switch flipped OFF → ON in Settings → Accessibility → Motion).
- [x] Timezone pinning: iOS Simulator inherits host macOS timezone; no simulator-wide switch exists (`TZ` is per-process via app launch env). Kept out of config.
- [x] **Real bugs caught by S1:**
  1. `simctl status_bar override --time 9:41` pins the rendered screenshot to `09:41`, **but Maestro's a11y tree still emits the live wall clock (`14:23`)** in a separate system-UI sibling window (`root.children[1]` in CLI, `elements[1..2]` in `inspect_screen`, and inset `x=17, y=0, h=32` on iPad). Fixed by stripping top status-bar overlays in `src/maestro-hierarchy.ts` (preserving non-status-bar overlays like system alerts).
  2. CLI `maestro hierarchy` emits a synthetic root with `bounds: "[0,0][0,0]"`, which caused `maskRects()` to fall back to `scale = 1` instead of `3`. Fixed in both `src/maestro-hierarchy.ts` and `src/store.ts`.
  3. `@modelcontextprotocol/sdk`'s default `callTool` timeout (60 s) can fire during Maestro's first XCTest runner boot. Raised to 5 min for `run` and 60 s for `inspect_screen`.
  4. On iPadOS 26.3, `simctl status_bar override` pins time (`09:41`) but does not override the live calendar date in the iPad status bar (`Mon Dec 7`). On iPhone, no date is rendered.

## Pass bars (measured)

| Bar | Requirement | Result |
|---|---|---|
| Correctness | PNG + tree match on 5/5 screens | ✅ **5/5 screens** on iOS Settings (`maestro mcp`) and 5/5 on 5-screen SwiftUI `LookciDemo.app` (Journaly's Expo 58 Release simulator build hit a prebuilt `ExpoApplication` module crash; dogfood 50-run gate moved to Pocketify (Flutter) and passed with 0/200 false diffs on 2026-12-08, see [#1](https://github.com/ychetra/lookci/issues/1#issuecomment-7509278034)) |
| Speed | Segment overhead ≤ 2× single `maestro test` | ✅ **35.2 s vs 44.1 s (0.80×)** using persistent `maestro mcp` (`inspect_screen` 121–147 ms/screen); full end-to-end `lookci capture` (install + determinism + 5 segments + settle + 10 masked hierarchies) = **52.1 s** |
| Stability | 0 pixel diffs between two runs after settle | ✅ **5/5 `unchanged`** (0 changed pixels, 0 semantic diffs, exit 0) on `LookciDemo.app` with live changing Unix timestamp masked by `accessibilityIdentifier: dynamic-timestamp` |

## Output

- Decision row **D15** in `02-decision-log.md`: **Option A over persistent `maestro mcp` stdio (`src/maestro.ts`)**.
- Real fixtures committed in `test/fixtures/` (`maestro-inspect-settings-home.json`, `maestro-inspect-settings-accessibility.json`, `maestro-hierarchy-cli-motion.json`); assumed fixture deleted; `src/maestro-hierarchy.ts` rewritten with O(n) JSON scanner and 11 unit tests.
