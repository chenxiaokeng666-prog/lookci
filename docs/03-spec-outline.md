# 03 — lookci v2: Spec Outline (for sign-off)

> Outline only. Every line traces to a decision in `02-decision-log.md` (D#). Full spec sections get written after owner sign-off + spike S1.

## 1. One-liner

**Deterministic visual review for real mobile app screens. Runs on your Mac, any stack. Your coding agent checks every screen before you do.**

## 2. Non-goals (v2.0)

- Building apps (D2) · Android (v2.1, D6) · new test DSL (D3) · AI verdict as merge gate (D3) · agent approve (D3/D11) · per-screenshot pricing (D5) · cloud device farm (Stage 2 only on request, D13) · Storybook/component snapshots (D3).

## 3. Components

| # | Component | License (D4) | Milestone (D14) |
|---|---|---|---|
| C1 | `lookci` CLI: `init`, `capture`, `diff`, `review` (local HTML), `mcp`, `upload` | Apache-2.0 | M1 |
| C2 | Capture runner: install `.app`, apply determinism rules, run Maestro flows, collect PNG + a11y tree + fingerprint | Apache-2.0 | M1 |
| C3 | Diff engine: pixel (perceptual) + a11y-tree semantic diff + a11y audit, text-first output | Apache-2.0 | M1 |
| C4 | MCP server: 6 tools (D11) + agent skill / AGENTS.md snippet | Apache-2.0 | M1 |
| C5 | Portal: baselines, PR review UI, approvals, GitHub App + check-runs, history | FSL-1.1-ALv2 | M2 |
| C6 | Managed runners, SSO-lite, Slack | Closed | M3+ |

## 4. Core flows

1. **Local agent loop (M1):** agent edits UI → `capture` (affected screens) → `diff` vs local baseline → fix or `explain_intent` → PR. (doc 01 §4.2)
2. **CI check (M2):** customer CI builds `.app` → `lookci capture --upload` on BYO runner → portal diffs vs merge-base baseline (D8) → GitHub check → human approves → promote on merge.
3. **Runtime upgrade (M2):** fingerprint changes (new Xcode/iOS) → compare refused (D9 rule 6) → one batch "re-baseline" PR.

## 5. Config sketch (illustrative, not final)

```yaml
# lookci.yml
app:
  ios: build/MyApp.app            # artifact from existing CI (D2)
flows: .maestro/                  # existing flows; screens = takeScreenshot names (D10)
device: { ios: "iPhone 16", runtime: "iOS 26.1" }
determinism:
  statusBar: fixed
  locale: en_US
  timezone: UTC
  appearance: [light, dark]
  masks: [ "a11y:timestamp-label" ]
affected:                         # selective capture for agents
  "src/screens/Settings/**": [settings, settings-edit]
```

## 6. Data model (portal, M2)

`Org → Repo → App → Screen(name)` · `Run(commit, branch, pr?, fingerprint)` · `Capture(run, screen, png_hash, a11y_hash)` · `Baseline(app, branch, screen → capture)` · `Review(run, screen, status, reviewer, intent_note)`. Images content-addressed in S3/R2 (dedupe by hash).

## 7. Milestones & acceptance

| M | Ships | Done when |
|---|---|---|
| **S1** | Spike: a11y tree at screenshot instant | Method chosen, works on journaly |
| **M1** | C1–C4, OSS launch, 3 demo videos | < 2% false diffs / 50 runs on 3 apps (D9); agent catches an untouched-screen break in each demo; README + one-command quickstart |
| **M2** | C5 for 5 design partners | ≥ 3 teams keep check required for 2 weeks |
| **M3** | Billing, Team $49 | ≥ 3 paying (doc 01 §6) |
| **v2.1** | Android (Linux KVM) | Same 2% gate on Android |

## 8. Full-spec sections to write after sign-off

1. Baseline resolution (merge-base, rebase, squash, stacked PRs) — D8
2. Determinism rules: exact `simctl`/launch-arg mechanics per rule — D9
3. Semantic diff format (text schema agents read) — D3/D11
4. MCP tool schemas + agent skill text — D11
5. GitHub App permissions + check-run states — D12
6. Self-host packaging — D12
