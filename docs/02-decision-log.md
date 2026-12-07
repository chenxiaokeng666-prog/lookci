# 02 — lookci v2: Decision Log

> One row per settled decision. Source of truth for the spec later. Rationale lives in `01-lookci-v2-research-and-moat.md`.

| ID | Date | Decision | Why (short) | Revisit if |
|---|---|---|---|---|
| D1 | 2026-12-07 | **ICP = bare React Native + native Swift/Kotlin teams, 3–20 mobile devs, not on Expo's paid cloud.** Expo apps still work; Flutter later. Owner's apps (journaly, pocketify, daytella) are design partner #0. | Expo Simulators/Agentic CI and Sentry Snapshots own their captive users; any-stack + self-host is unowned. | < 5 of 20 interview quotes come from this ICP. |
| D2 | 2026-12-07 | **Capture-only. lookci never compiles apps.** Input = `.app` / `.apk` / `.aab`-derived APK from the team's existing CI (GHA, EAS, Xcode Cloud). | Builds cost 15–25 Mac-min per PR; capture costs 3–6. Keeps $49 tier at ~95% margin (Stage 1) and Pro at ~85% (Stage 2). | Never, unless a customer pays for builds separately. |
| D3 | 2026-12-07 | **Diff unit = real-app screens reached via the team's existing Maestro flows; compared by pixel + accessibility tree (deterministic).** No new test DSL. No AI verdict as a merge gate. **No agent-callable approve tool.** | Flow-level + semantic a11y diff is the uncloned part; AI verdicts are non-reproducible; agent approval = reward hacking. | Teams without Maestro flows are > 50% of design partners → add a "screen list" fallback. |

| D4 | 2026-12-07 | **License split:** CLI, capture runner, diff engine, MCP = **Apache-2.0**; review portal = **FSL-1.1-ALv2** (self-host OK, no resale, Apache after 2 yrs); managed runners + SSO = closed. | Stars + job signal on the dev-facing part; blocks hosted resale. Note: FSL is not OSI "open source" — say "source-available" for the portal. | Community pushback on FSL, or a contributor-heavy portal. |
| D5 | 2026-12-07 | **Flat pricing, never per screenshot.** OSS $0 · Hosted Free $0 (1 app, 14-day history, public repos) · **Team $49/mo** (BYO runner only, 3 apps, unlimited screens, 90-day history, required check, approvals) · **Pro $199/mo** (300 managed min incl., then $0.15/min, flake history, Slack, SSO-lite, 1-yr history). | Per-screenshot pricing punishes coverage; only Pro carries Mac cost → ~85% margin. | Design partners balk at $49 or Pro minutes run negative margin. |
| D6 | 2026-12-07 | **iOS first in v2.0; Android in v2.1.** | iOS pain is highest (Mac-only, sim drift, no Paparazzi equivalent). | Design partners are Android-heavy. |
| D7 | 2026-12-07 | **Fresh repo `ychetra/lookci` for v2.** v1 = reference only; port modules after `03-v1-salvage-audit.md`. v1 code not on this Mac yet. | Avoid inheriting v1 assumptions (build step, Expo coupling). | Audit shows v1 core already matches D2/D3. |

| D8 | 2026-12-07 | **Baselines live in lookci, not git.** Compare PR vs last approved capture on the base branch's merge-base; PR approvals promote on merge; branch-isolated. | Git baselines bloat + no in-PR review. Rebase/squash/stacked-PR handling is moat work → own spec section. | — |
| D9 | 2026-12-07 | **Determinism v1 = 8 rules:** status-bar override · locale/tz/appearance pinned · animations off + Reduce Motion · keyboard dismissed · settle (2 identical frames, timeout) · **environment fingerprint, refuse cross-fingerprint compares** · a11y-id masks · 3-sample only on flagged screens. Gate: **< 2% false diffs over 50 runs.** | Each rule maps to a known flake source (doc 01 §1.3). | Dogfood misses the 2% gate. |
| D10 | 2026-12-07 | **Screen = named `takeScreenshot: <name>` step in existing Maestro flows**, a11y tree captured at the same instant. | No new DSL; teams already name what matters. | Spike S1 fails. |
| D11 | 2026-12-07 | **MCP surface frozen at 6 tools:** `capture`, `diff`, `screen`, `audit`, `explain_intent`, `pr_status`. Local stdio via `npx lookci mcp`, no account. One shared agent skill / AGENTS.md snippet. No agent approve. | Smallest surface agents need; grow only from design-partner use. | — |

| D12 | 2026-12-07 | **Portal = one Docker image; needs only Postgres + S3-compatible storage + GitHub App.** Hosted: Supabase/Neon Postgres + Cloudflare R2 + one container host. Self-host: `docker compose` (Postgres + MinIO or any S3). Auth via GitHub App OAuth. | Self-host must be one command; avoid requiring the whole Supabase stack. | — |
| D13 | 2026-12-07 | **Stage-2 supplier = Blacksmith (M4), chosen only when D5 trigger fires.** Runners are interchangeable: anything that runs `lookci capture`. Stage-3 trigger: managed Mac spend > $150/mo × 2 months AND MRR ≥ $1,500. | Cheapest M4 + flex discount; no lock-in. | Price change > 25%. |
| D14 | 2026-12-07 | **Launch order:** (1) OSS CLI + MCP + determinism + local diff, no account, 3 demo videos on owner's apps → (2) hosted portal + GitHub check for 5 design partners only → (3) charge $49 once ≥ 3 keep the check required. | Stars/job signal in weeks at $0 hosting; paid only after proof. | — |
| D15 | 2026-12-07 | **Spike S1 winner = Option A over persistent `maestro mcp` stdio (`run` + `inspect_screen`).** Strip iOS status-bar sibling windows from the hierarchy; derive root frame from the app child when Maestro emits `[0,0][0,0]`. | Keeps one JVM + one XCTest driver warm: 5 segmented screens + 5 hierarchy dumps ran in **35.2 s vs 44.1 s** for a single `maestro test` (**0.80×**, well under the 2× bar); `inspect_screen` takes **121–147 ms** (7 KB compact JSON) vs **13.2 s** (168 KB) via CLI subprocess. App state survived 5/5 segments; end-to-end 5-screen diff hit **0 changed pixels, 0 semantic diffs** with a masked live timestamp. | Maestro breaks `maestro mcp` tool schemas → fall back to CLI or Option B; or full iOS `button`/`switch` roles needed for audit → add XCUITest role supplement in M1.1 (Maestro 2.13.0 omits `elementType`/`clickable` on iOS). |

## Spikes

- **S1 — a11y tree at screenshot instant:** ✅ **RESOLVED (D15).** Full measurements and verified checkboxes in `04-spike-s1-a11y-capture.md`. Real fixtures committed in `test/fixtures/`.

## Open (next rounds)

- None blocking M1. Deferred: paid-feature naming (marketing, not design) · v1 salvage (D7, needs v1 code on this Mac) · 50-run flake gate on owner's apps (journaly/pocketify/daytella) once Journaly's Expo 58 simulator native module issue is resolved.
