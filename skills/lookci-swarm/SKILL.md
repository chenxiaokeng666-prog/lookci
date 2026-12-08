---
name: lookci-swarm
description: Swarm review of changed screens with up to five parallel subagents, one per region concern (top, bottom, overflow, pixel, slop), over the lookci MCP tools. Use from the lookci pipeline's review step when more than one screen changed, or when asked for a swarm or multi-agent screen review.
---

# lookci swarm

You are the lead. Capture stays with you, serial, on one device. Subagents read stored artifacts only, so they never touch the simulator or emulator. lookci finds and stores; a human accepts. Mode (YOLO or Review) is handled by the `lookci` skill; you return its input.

## Steps

1. **Capture and diff** per the `lookci` skill, steps 1–2 (`affectedSince` first). Done when you hold a run id and the **changed screens**: `CHANGED` and `NEW`. Only they are reviewed.
2. **Read the cache:** no changed screens means skip to step 5 (`screens: []` is an error). Otherwise `review {runId, screens: [<changed>]}`. Each `cached  <screen>  <concern>  <note>` line is a verdict on identical pixels, tree, baseline and masks: reuse it. Done when you hold every (screen, concern) pair with no `cached` line.
3. **Fan out:** ONE message, one subagent per concern that still has pairs, at most five, each on a small fast model. Give each the brief below plus only its concern's checks and `screen` kinds. Done when all have returned.
4. **Store verdicts:** `review {runId, verdicts: [{screen, concern, note}]}` for every returned verdict. Done when each pair from step 2 shows a `cached` line.
5. **Merge:** hand the findings and verdicts back to the `lookci` skill, step 4 (one numbered task list per screen). A verdict `regression` becomes a task; `intended` goes to `explain_intent`; `ok` adds nothing.

## Concerns

| Concern | `review` checks | `screen` kinds | Look at |
| --- | --- | --- | --- |
| `top` | `insets`, `overlap` | `annotated` | Status bar, safe area, nav bar, header: content under the status bar or notch, title truncation, back affordance. Findings whose rect starts in the upper half |
| `bottom` | `insets`, `overlap` | `annotated` | Tab bar, home indicator, nav bar, keyboard, floating button over the last row. Findings whose rect starts in the lower half |
| `overflow` | `clipped`, `layout`, `a11y` | `annotated` | Clipping, truncation, text past its container, misaligned edges, the large-text variant |
| `pixel` | `pixel` | `compare`, `diff` | Changed regions vs baseline: icons, colours, images |
| `slop` | `contrast`, `a11y`, `copy`, `emoji-icon`, `placeholder-copy`, `vague-error` | `annotated` | Contrast, tap targets and labels, doubled or placeholder copy, emoji icons, vague errors, taste |

## Subagent brief

> You review the `<concern>` concern of lookci run `<runId>`, screens `<screens>`, with only the lookci MCP tools `review` and `screen`. Call `review {runId, screens, checks: [<checks>]}`. For each screen fetch `screen {screen, kind}` for the kinds `<kinds>` and look for: `<look at>`. Return one line per screen: `<screen>  <ok|intended|regression>  <severity>  <rect in pt>  <element and issue in one sentence>`. `suggest` findings are taste: report them as `ok` with the note. A user's gradient or brand colour, or anything in `style.allow`, is intentional. Leave `capture`, `explain_intent`, `lookci accept`, baselines and code edits to the lead.

A verdict `note` is that line minus the screen name, under 2000 characters.

## Rules

- At most five subagents, all started in one message; the lead never captures in parallel.
- Reuse every `cached` verdict; re-review a pair only when its line is missing.
