# 07 — Plan: YOLO/Review modes, region swarm, annotated before/after, Android, site, pricing

> Owner request 2026-12-08. Research: `docs/research/mobile-mcp-and-antislop.md`, `docs/research/site-critique-and-pricing.md`.
> Settled with owner: YOLO = fixes only (baselines stay human), fold iOS-MCP ideas in, Android full parity now, site cursor = B (Swarm).

## Destination

A coding agent runs `lookci` on a real iOS **and** Android app, a swarm of ≤5 agents finds issues by screen region, and the human sees **annotated before → after images in chat** (numbered red circles on issues, green on fixes). YOLO (default) fixes everything; Review walks screen by screen. Shown on lookci.dev with real runs on journaly, pocketify and daytella.

## Design

### 1. Modes (D20)
Same pipeline for both: `capture → diff → review (deterministic) → swarm verdicts → numbered task list`.

| | YOLO (default) | Review |
|---|---|---|
| Task list | printed once, numbered `#1..n` per screen | same |
| Fixes | agent implements all, recaptures, re-reviews; max 3 loops | per screen: show annotated before, human picks which `#n` to fix (AskUserQuestion), then after |
| Output | one summary: per screen `compare` image + "fixed #1 #2, left #3 (taste)" | same, one screen at a time |
| Baselines | **never** moved by the agent; ends with "run `lookci accept`" | same |

Set by `mode: yolo|review` in `lookci.yml` or the skill argument. Taste findings (gradients, palette, "generic hero") are severity `suggest`: never block, never auto-fixed in YOLO unless `style.fixSuggestions: true`; brand choices are allowed via `style.allow: [gradient, …]`.

### 2. Region swarm (amends D19 concerns)
Five agents, one per concern, each gets only its band's findings + crops:

| Agent | Looks at | Deterministic rules behind it |
|---|---|---|
| top | status bar, safe area, nav/header | `insets` (top), `overlap` |
| bottom | tab bar, home indicator, nav bar, keyboard, FAB | `insets` (bottom), `overlap` |
| overflow | clipping, truncation, large-text variant | `clipped`, existing truncated, `layout` |
| pixel | regressions vs baseline | existing `pixel` |
| slop | contrast, targets, labels, emoji icons, placeholder copy, taste | `contrast`, `a11y`, `copy`, new copy rules |

Bands are computed from safe-area insets (top = status bar + first nav row; bottom = last tab/nav row + home indicator). Verdict cache key unchanged (D19); concern names change → old cache entries just miss.

### 3. Annotated images (no new MCP tool, D11 holds)
`screen` gains `kind: annotated | compare`:
- `annotated`: current PNG + numbered circles/boxes for each finding (red error, amber warn, blue suggest).
- `compare`: before (baseline or pre-fix run) | arrow | after, circles on before, green checks on fixed spots.
Pure module `src/annotate.ts` (pngjs + 5×7 bitmap digits, no new deps). `review.html` gets the same images and print CSS ("print the pages").

### 4. New deterministic checks (from research)
`insets`, `clipped`, `overlap`, `contrast` (4.5:1 < 18pt, 3:1 ≥ 18pt), `emoji-icon`, `placeholder-copy`, `vague-error`; Android targets 48dp (32dp at screen edge). Capture variants in config: `variants: [largeText, dark]` re-run the same checks. SARIF output + exit 2 for CI.

### 5. Android (D21, moves D6 forward)
`src/android.ts` mirroring `src/ios.ts`: emulator boot `-no-window`, demo-mode status bar, locale, `-timezone`, dark mode, animation scales 0, `screencap`. Config `app.android` / `device.android`; fingerprint `platform: ios|android` + density, fontScale, tz, system image. Maestro Android hierarchy gives `class`/`clickable` → roles. Spike first on `Journaly_Dev` (font/animation commands unverified).

### 6. iOS-MCP ideas folded in
Deep link per screen (`openLink`), device logs attached on a crash/unsettled screen, `describe` = existing `screen kind:a11y`. Nothing else: those MCPs drive devices; lookci judges screens.

### 7. Real use case
Install Maestro. Write 4–6 screen flows for journaly (iOS `.app` + `.apk` exist), pocketify (`Runner.app` + apk), daytella (iOS only, needs a sim build). Run the swarm on both platforms, keep the real findings and fixes on branches in those repos (no pushes), export `compare` images for the site.

### 8. Site
Swarm cursor (B) site-wide with fallbacks; hero shows the payoff above the fold; tools as a 3×2 grid (Look / Judge / Talk) + gate column to `lookci accept`; **one-click setup** ("Copy setup prompt" button + `claude mcp add` / `codex mcp add` / `agy mcp add` one-liners + Cursor and VS Code deeplinks); real output (diff text, compare images, PR check); pricing simplified (one $0 card); waitlist actually delivered; docs ~20% less text, fix MCP loop diagram, collapse SKILL.md, refresh `review` params.

### 9. Pricing (proposal, D22)
Free forever: everything local — CLI, MCP, swarm skill, YOLO/Review, annotated images, Android. Paid = what a **team** needs and what costs us money:

| Tier | Price | What makes them pay |
|---|---|---|
| Hosted Free | $0 | 1 app, public repos, 14-day history, PR comment with compare images |
| Team | $49/mo | required PR check, teammates review + accept in browser, private repos, 3 apps, 90-day history, **shared verdict cache** (unchanged screens never re-reviewed → fewer agent tokens), Slack |
| Pro | $199/mo | managed Mac + Android runners (300 min), variant matrix (dark × large text × locales × devices), flake history + auto-quarantine, org style rules (allowed gradients/brand), SSO-lite, 1-yr history |

Paywall moments: 2nd reviewer, private repo, 2nd app, history > 14 days, matrix, managed runners. Proof of use = D18 counts (paid pilots, required-check retention) + hosted metrics (checks run, findings fixed); no CLI telemetry.

## Tickets (in order)
1. ADRs D20 modes, D21 Android now, D22 pricing gates; amend D19 concerns. *(docs)*
2. `src/annotate.ts` + `screen kind: annotated|compare` + review.html print. *(TDD)*
3. New checks (insets, clipped, overlap, contrast, copy rules, `suggest` severity, style.allow). *(TDD, parallel with 4)*
4. Android spike on `Journaly_Dev`, then `src/android.ts` + config + fingerprint + capture branch. *(TDD + device-qa)*
5. Swarm + lookci skills rewrite: regions, modes, numbered task list, loops.
6. Maestro install + flows for the 3 apps; real swarm runs iOS + Android; export images.
7. Site: design refs → cursor B, hero, tools grid, one-click setup, output, pricing, waitlist, docs trim.
8. `feature-gate run` per PR; push only on PASS + owner OK.
