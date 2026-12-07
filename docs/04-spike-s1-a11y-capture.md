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

## Verify during the spike (assumptions in the code today)

- [ ] Maestro device flag name: `maestro --device <udid> …` (code assumes `--device`).
- [ ] `maestro hierarchy` prints JSON for the current screen on iOS, and its node shape (attributes, bounds format).
- [ ] App state survives between segment runs (no relaunch unless the segment says `launchApp`).
- [ ] `defaults write -g AppleLanguages/AppleLocale` via `simctl spawn` takes effect after app relaunch.
- [ ] `defaults write com.apple.Accessibility ReduceMotionEnabled` via `simctl spawn` takes effect.
- [ ] Timezone pinning: is there any way short of an app launch env var? (Not in config until answered.)

## Pass bars

| Bar | A passes if |
|---|---|
| Correctness | PNG and tree describe the same frame on 5/5 screens, 10/10 runs |
| Speed | Segment overhead ≤ 2× a single `maestro test` of the whole flow |
| Stability | 0 pixel diffs between the two runs after settle (D9 gate is < 2% over 50) |

## Output

- Decision row **D15** in `02-decision-log.md` (A, B or C).
- Fixture files + `src/maestro-hierarchy.ts` adapter (raw → `A11yNode`) with a test against the real fixture.
