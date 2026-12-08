---
name: lookci
description: Visual review of real iOS app screens through the lookci MCP tools. Use after changing anything a user can see in a mobile app (UI code, styles, copy, layout, assets), before opening a PR, or when asked whether a screen changed.
---

# lookci

lookci captures the app's screens on the iOS simulator and compares them with baselines a human accepted. You check; a human accepts.

## Loop

1. **Capture** with `capture`. Pass `affectedSince: "<base branch>"` to capture only the screens mapped to your changed files; pass `screens` when you know them. Done when it returns a run id.
2. **Diff** with `diff`. Done when every screen reads `unchanged`, or you have a verdict for each `CHANGED`, `NEW` and `MISSING` screen.
3. For each changed screen, decide **intended** or **regression**. Read the semantic lines first (`~` changed, `-` removed, `+` added, `↕` shifted); fetch `screen` with `kind: "diff"` or `"current"` when pixels changed with no semantic lines.
   - Regression: fix the code, go back to step 1.
   - Intended: call `explain_intent` with one sentence a reviewer can check against the image ("Save renamed to Submit per issue #12").
4. **Review** with `review`. Findings include a screen and a rect in pt, plus the element name when available. Fix the `error` and `warn` lines your change caused. Judge `info` pixel lines using step 3. If a check was skipped, report the reason and resolve it before calling the run clean. With more than one changed screen, run this step with the `lookci-swarm` skill.
5. Report to the human: run id, each changed screen with its verdict, and that they accept with `lookci accept` after review.

## Rules

- Baselines change only when a human runs `lookci accept`. Your job ends at `explain_intent`; leave `lookci accept` and edits under `.lookci/baselines/` to the human.
- `⚠ unstable: never settled` means the screen kept moving (animation, clock, spinner). Add `waitForAnimationToEnd` before its `takeScreenshot`, or ask the human to mask the element in `lookci.yml`.
- `No baselines for fingerprint …` means this Xcode/simulator has no accepted screens yet. Say so; it is not a failure.
