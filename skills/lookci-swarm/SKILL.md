---
name: lookci-swarm
description: Swarm review of changed screens with a few parallel subagents, one per region concern (top, bottom, overflow, pixel, slop), over the lookci MCP tools. Use from the lookci pipeline's review step when more than one screen changed, or when asked for a swarm or multi-agent screen review.
---

# lookci swarm

You are the lead. Capture stays serial on one device, and lookci boots and shuts down its own devices. Subagents read stored artifacts only. lookci finds and stores; a human accepts. The `lookci` skill handles the mode (YOLO or Review); you return its input.

## Steps

1. **Capture and diff** per the `lookci` skill, steps 1–2 (`affectedSince` first). Done when you hold the **changed pairs**: each `CHANGED` or `NEW` screen with its run id. A matrix capture has one run per device and variant; the same screen on two devices is two pairs.
2. **Read the cache:** no pairs means skip to step 5. Otherwise `review {runId, screens: [<changed>]}` per run. Each `cached  <screen>  <concern>  <note>` line is a verdict on identical pixels, tree, baseline and masks: reuse it. Done when you hold every (run, screen, concern) with no `cached` line. Cached ones are never re-reviewed.
3. **Fan out** only when at least two pairs still need review. ONE message, at most 3 subagents, grouped as in the table. Use 5 (one per concern) only for 6 or more pairs. Run them on the cheapest capable model (Haiku or Sonnet in Claude Code; the host's small fast tier elsewhere). Give each the brief below with only its concern's findings and `annotated` images. Done when all have returned.
4. **Store verdicts:** `review {runId, verdicts: [{screen, concern, note}]}` for every returned verdict. Done when each pair from step 2 shows a `cached` line.
5. **Merge:** hand the findings and verdicts back to the `lookci` skill, step 4 (one numbered task list per screen, headed by device and variant for a matrix). A verdict `regression` becomes a task; `intended` goes to `explain_intent`; `ok` adds nothing.

## Concerns

| Concern | Default group of 3 | `review` checks | Look at |
| --- | --- | --- | --- |
| `top` | edges | `insets`, `overlap` | Status bar, safe area, header: content under the notch, title truncation. Findings starting in the upper half |
| `bottom` | edges | `insets`, `overlap` | Tab bar, home indicator, keyboard, floating button over the last row. Findings starting in the lower half |
| `overflow` | overflow | `clipped`, `layout`, `a11y` | Clipping, truncation, text past its container, misaligned edges; largest on small phones and the large-text variant |
| `pixel` | pixel and slop | `pixel` | Changed regions vs baseline: icons, colours, images |
| `slop` | pixel and slop | `contrast`, `a11y`, `copy`, `emoji-icon`, `placeholder-copy`, `vague-error` | Contrast, tap targets, labels, doubled or placeholder copy, emoji icons, taste |

## Subagent brief

> You review `<concerns>` of lookci run `<runId>`, screens `<screens>`, through the lookci MCP tools `review` and `screen` only. Call `review {runId, screens, checks: [<checks>]}` and keep only your concern's findings. Fetch `screen {screen, kind: "annotated"}` per screen (`compare` or `diff` for `pixel`) and look for: `<look at>`. Return one line per screen: `<screen>  <ok|intended|regression>  <severity>  <rect in pt>  <element and issue in one sentence>`. `suggest` findings are taste: report them as `ok` with the note. A user's gradient or brand colour, or anything in `style.allow`, is intentional.

A verdict `note` is that line minus the screen name, under 2000 characters.

## Rules

- Subagents hold `review` and `screen`; the lead alone runs `capture`, builds, simulators, `explain_intent` and code edits. `lookci accept` stays with the human.
- One screen needing review: the lead reads its findings directly.
