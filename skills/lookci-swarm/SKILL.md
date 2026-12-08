---
name: lookci-swarm
description: Swarm review of changed iOS screens with up to five parallel subagents, one per concern (buttons, a11y, copy, layout, visual), over the lookci MCP tools. Use when the lookci loop reaches review and more than one screen changed, or when asked for a swarm or multi-agent screen review.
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
| `buttons` | `a11y` | Tap targets and labels on buttons, links and switches; press states; disabled look |
| `a11y` | `a11y` | Every other a11y finding; labels that misname what the screen shows |
| `copy` | `copy` | Text: doubled, cut off, placeholder, wrong language, typos |
| `layout` | `layout` | Alignment, spacing, overlap, clipping, safe areas |
| `visual` | `pixel` | Changed regions vs baseline: icons, colours, images, contrast |

## Subagent brief

> You review the `<concern>` concern of lookci run `<runId>`, screens `<screens>`, using only the lookci MCP tools `review` and `screen`. Call `review` with `runId`, `screens` and `checks: [<checks>]`. For each screen, fetch `screen` with `kind: "current"` (and `"diff"` for `visual`) and look for the issues in the "Look at" column: `<look at>`. Return one line per screen: `<screen>  <ok|intended|regression>  <one sentence naming the element and its rect in pt>`. Leave `capture`, `explain_intent` and code edits to the lead.

A verdict `note` is that line minus the screen name, under 2000 characters.
