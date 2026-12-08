# 06 — UX cases (the bar, not taste)

> Owner-approved 2026-12-07. Good UX here means **every case below passes**. Cases 1–6 are tests in `test/review.test.ts` and `test/mcp.test.ts`. Cases 7–12 are the visual bar for any site or portal change and are checked by eye at 390 px and 1280 px, light and dark.

## The agent (MCP `review` output)

| # | Case | How it's checked |
|---|---|---|
| 1 | Every finding has **check · screen · rect (pt) · severity · one-line note ≤ 80 chars** | Test parses every line |
| 2 | A clean run is **one line**: `11 checks, 0 findings` (the count is the checks that ran). Incomplete reviews identify skipped checks and screens. | Test |
| 3 | The same capture twice gives **byte-identical** findings | Test runs review twice |
| 4 | **0 false positives on the real fixtures**: Copy, Layout and Pixel add nothing; A11y matches `audit` exactly (its rules are already tested on those fixtures) | Test over `test/fixtures/` |
| 5 | Use a quoted label or `[id …]` when a matching element can be identified. The screen and rectangle locate findings without a usable element label. | Test |
| 6 | Checks take **< 1 s per screen** over stored files | Test on a 1170×2532 pair |

## The human (site and portal)

| # | Case |
|---|---|
| 7 | No bubble overlaps another bubble or its own box, at 390 px and 1280 px |
| 8 | One line per finding; labels ≤ 6 words |
| 9 | Every motion step has a reason; the full loop is ≤ 9 s; reduced motion shows the final state |
| 10 | WCAG AA contrast in light and dark |
| 11 | At 390 px: no horizontal scroll, tap targets ≥ 44 pt |
| 12 | Honesty: every visual claim maps to a shipped tool, or it's labelled preview. lookci **finds**; the coding agent **fixes** (D3, D11) |

## The checks (first four: D17; the rest: D21)

| Check | Finds | Severity |
|---|---|---|
| a11y | `audit` rules: missing label (error), target < 44 pt, truncated text (warn) | error / warn |
| copy | The same visible sibling text stacked twice, gap ≤ half its height | warn |
| layout | An isolated left edge 2–8 pt off the shared edge of comparable siblings | warn |
| pixel | Up to eight changed regions vs the baseline and a count of the rest. Masks apply to both captures. Names require overlap with changed pixels. | info |
| insets, clipped, overlap, contrast | Region rules, see `docs/05-spec.md` §3.5 and `docs/audit.md`. | warn |
| emoji-icon, vague-error | Taste: an emoji-only label, error copy with no cause. | suggest |
| placeholder-copy | Lorem ipsum, John Doe, TODO, stub email, `$0.00` ×3, Untitled. | warn |
