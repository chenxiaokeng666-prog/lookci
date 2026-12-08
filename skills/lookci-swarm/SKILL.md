---
name: lookci-swarm
description: Swarm review of changed iOS screens with up to five parallel subagents, one per region concern (top, bottom, overflow, pixel, slop), over the lookci MCP tools. Use when the lookci loop reaches review and more than one screen changed, or when asked for a swarm or multi-agent screen review.
---

# lookci swarm

You are the lead. Capture stays with you, serial, on one simulator. Subagents only read stored artifacts, so they never touch the simulator. lookci finds and stores; a human accepts.

## Steps

1. **Capture and diff** with the `lookci` skill loop, steps 1–3. Done when you hold a run id and the list of `CHANGED` and `NEW` screens. Those are the **changed screens**; the swarm reviews only them.
2. **Read the cache:** with no changed screens, the swarm is done: skip to step 5 (never send `screens: []`, it is an error). Otherwise call `review` with `runId` and `screens: <changed screens>`. Every `cached  <screen>  <concern>  <note>` line is a verdict on identical pixels, tree and baseline: reuse it as is. Done when you have the list of (screen, concern) pairs with no `cached` line.
3. **Fan out:** start one subagent per concern that still has pairs, at most five, all in one message, each on a small fast model (Sonnet). Give each the brief below with its concern, run id and screens. Done when every subagent has returned.
4. **Store verdicts:** call `review` with the same `runId` and `verdicts: [{ screen, concern, note }]` for every returned verdict. Done when the reply shows a `cached` line for every pair from step 2.
5. **Act:** fix each `regression` in code and go back to step 1, or call `explain_intent` once per screen whose verdicts are all `ok` or `intended`. Report to the human per the `lookci` skill, step 5.

## Concerns

| Concern | `review` checks | Look at |
| --- | --- | --- |
| `top` | `insets`, `overlap` | Status bar, safe area, nav bar and header: content under the status bar or Dynamic Island, title truncation, back affordance. Take findings whose rect starts in the upper half |
| `bottom` | `insets`, `overlap` | Tab bar, home indicator, nav bar, keyboard, floating buttons over the last row. Take findings whose rect starts in the lower half |
| `overflow` | `clipped`, `layout`, `a11y` | Clipping, truncation, text pushed past its container, misaligned edges; the large-text variant |
| `pixel` | `pixel` | Changed regions vs baseline: icons, colours, images |
| `slop` | `contrast`, `a11y`, `copy`, `emoji-icon`, `placeholder-copy`, `vague-error` | Contrast, tap targets and labels, doubled or placeholder copy, emoji icons, vague errors, taste (`suggest` findings are never regressions) |

## Subagent brief

> You review the `<concern>` concern of lookci run `<runId>`, screens `<screens>`, using only the lookci MCP tools `review` and `screen`. Call `review` with `runId`, `screens` and `checks: [<checks>]`. For each screen, fetch `screen` with `kind: "current"` (and `"diff"` for `pixel`) and look for the issues in the "Look at" column: `<look at>`. Return one line per screen: `<screen>  <ok|intended|regression>  <one sentence naming the element and its rect in pt>`. Leave `capture`, `explain_intent` and code edits to the lead.

A verdict `note` is that line minus the screen name, under 2000 characters.
