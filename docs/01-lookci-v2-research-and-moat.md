# 01 — lookci v2: Research, Moat & Stage Economics

> Status: **research + recommendations, not a spec.** Written 2026-12-07. v1 code lives unpushed on Mac 1; nothing here assumes its internals.
> Prices are a **late-2026 snapshot** from vendor pages and third-party trackers. Where sources conflict, it says so. Re-verify before quoting any price publicly.

---

## TL;DR (read this if nothing else)

1. **The market moved in the last 60 days.** Expo Simulators (cloud sims for agents) went GA on paid plans **2026-11-12**; Expo's Agentic CI / QA Swarm is in partner beta; **Sentry Snapshots** (ex-Emerge) is in open beta with GitHub check + approve; **Chromatic** has React Native visual testing in early access; Maestro ships `assertScreenshot` + AI assertions; Percy integrates with Maestro. "Mobile screenshot diff on PRs" is **no longer an empty category.**
2. **Agent device-driving is saturated** (Argent by Software Mansion, Callstack `agent-device`, `mobile-mcp`, Expo MCP, Limrun, Revyl MCP). **lookci must not build another device driver.** Use theirs.
3. **The gap that is still open:** *flow-level* (real app screens, not Storybook/Previews), *semantic* (accessibility-tree + pixel) PR review that **runs on your own Mac, for any stack (Expo, bare RN, Swift, Kotlin, Flutter), with no vendor platform lock-in**, and that emits an **agent-readable diff** so coding agents self-fix before a human looks.
4. **Economics rule: lookci never compiles apps.** Customers build where they already build (EAS, Xcode Cloud, GHA). lookci only *captures* (3–6 sim-minutes, not 15–25). This one decision is the difference between negative and ~85% gross margin in Stage 2.
5. **Moat for a solo builder is not code.** It is (a) an accumulated **determinism playbook** that makes mobile captures non-flaky, (b) a **semantic diff** format agents and humans both trust, (c) **baseline history + approval workflow** teams depend on, (d) **distribution** via OSS stars + MCP listings. Everything else is an afternoon clone.
6. **Biggest risk:** Expo bundles this for Expo users, Sentry bundles it for Sentry users. lookci's ICP must be teams that are **not** going to pay for either for this job, or that need **self-hosted / any-stack**.

---

## 1. Competitor map (2026)

### 1.1 Commercial

| Product | What it actually does | Price (late 2026) | Lock-in | Gap lookci can use |
|---|---|---|---|---|
| **Expo Simulators** + Expo MCP | Cloud iOS sims / Android emus driven by agents (Claude Code, Codex, Cursor); returns recordings + logs as evidence. Remote MCP at `mcp.expo.dev`. GA on paid plans 2026-11-12. | Starter **$19/mo**; 60 sim-min/mo included on paid plans (until 2027); then **~$0.10/sim-min** (~$6/hr). Builds: ~$1–4 overage per build (secondary source). | **Expo/EAS paid plan required.** Bare RN / native / Flutter = out. | Not a visual-review product: no baselines, no pixel/semantic diff history, no approval gate. Cloud-only. |
| **Expo Agentic CI / QA Swarm** | Agent tests a PR on a remote sim and posts verdict + evidence; swarm runs flows in parallel (one example: 4 iOS lanes, 16 min). | **Select partners only / limited beta**; Android incomplete. | Expo-only. | Verdicts are LLM judgment, not deterministic baselines → non-reproducible. lookci = deterministic baseline + agent explanation. |
| **Sentry Snapshots** (ex-Emerge Tools, acq. May 2025) | Upload PNGs from *any* tool (Paparazzi, Playwright, swift-snapshot-testing…) via `sentry-cli snapshots upload`; diffs; GitHub check fails on change; approve in check or Sentry UI. | **Open beta, pricing not published.** Assume it gets bundled into Sentry plans. | Sentry account + GitHub App; status checks GitHub-only. | **The most dangerous competitor.** It is "upload-anything diff + approve". It does *not* capture (you bring screenshots), no a11y-tree diff, no agent loop, not self-hostable. |
| **Chromatic (RN early access)** | Runs your **React Native Storybook** on hosted iOS Sim / Android Emu, snapshots stories vs baselines. | Free 5k snapshots; **Starter $179/mo (35k)**, **Pro $399/mo (85k)**, overage $0.008/snapshot. | **Storybook RN required**; component-level only; hosted only. | Teams without RN Storybook (most of them). Flow-level screens. Native/Flutter. |
| **BrowserStack App Percy / App Automate** | Visual review for native apps on real devices; integrates with Maestro, Appium, Espresso, XCUITest. | Per-screenshot (G2, Apr 2026): App Percy Visual Core **~$0.01**, Visual Cloud **~$0.03**/screenshot; free 1k–5k/mo (sources conflict). Enterprise = sales. | BrowserStack infra/account. | Expensive at volume, enterprise sales motion, no agent loop, no self-host. |
| **Maestro Cloud** | Hosted device runs of Maestro flows; local CLI + Studio are free OSS. `assertScreenshot` (default 95% match), `assertWithAI`, `assertNoDefectsWithAI`. | **~$250/device/mo** (iOS or Android), $125/browser/mo; enterprise custom. | Low (flows are OSS YAML). | `assertScreenshot` keeps baselines as files in git: no review UI, no history, no approvals, no flake triage. **lookci should *consume* Maestro flows, not compete.** |
| **Revyl** (YC) | AI-native mobile testing: natural-language tests on cloud devices, "Revyl Bot" PR reviews, CLI + MCP + agent skills. | Inconsistent: vendor page shows **$49/mo** (Mobile+Web); third parties list Solo $20 / Starter $250 / Team Pro $750. | Revyl cloud devices. | LLM-judged tests (non-deterministic), cloud-only. |
| **Limrun** (YC) | Disposable cloud iOS sims / Android emus for agents; `@limrun/mcp-server`; usage-billed (idle/build time). | **Not published.** (Comparable: AgentCloud $49/mo min + $0.0005/active-sec ≈ $1.80/hr.) | Limrun cloud. | Infra, not review. Could be a Stage-2 *supplier* for lookci. |
| **Appetize** | Browser-streamed sims/emus; billed by concurrent sessions and/or metered minutes. | **Quote-based**; free tier claims conflict (one says 30 min/mo, 2 concurrent). | Appetize cloud. | Preview-link product, no visual review. Shows "PR preview link" alone isn't a moat. |
| **Argos** (web, MIT) | OSS visual review portal for Playwright/Storybook/Vitest; mobile works if you upload screenshots. | Hobby free 5k; **Pro $100/mo flat (35k)**. | None (MIT). | **The business model lookci should copy**, applied to mobile + capture + agents. |

### 1.2 Open source building blocks (use, don't rebuild)

| Tool | Role for lookci |
|---|---|
| **Maestro** (Apache-2.0) | Flow driver: navigate to screens deterministically. lookci reads existing `.maestro/` flows. |
| **Callstack `agent-device`**, **Argent** (Software Mansion), **mobile-mcp** | Agent device control. lookci MCP should *call or sit beside* these, not duplicate tap/swipe tools. |
| **Paparazzi / Roborazzi / Compose Preview Screenshot Testing** | Android JVM screenshots, no emulator. Accept their PNG output as an input source. |
| **swift-snapshot-testing** | iOS unit-level snapshots. Same: accept output. |
| **Detox** | RN E2E; demo-mode status bar control is a determinism trick worth copying. |
| **Tart** (now OpenAI-owned; reportedly moving to FSL-1.1-ALv2 with fees dropped — **verify LICENSE**) | Stage 3 macOS VM fleet. Support risk: original team moved to OpenAI. |

### 1.3 Real developer complaints (evidence quality: medium — mostly docs/issues, few Reddit threads found)

- **CI ≠ local renders** (Loki issue #441): same tests, different pixels on CI → environment drift.
- **Simulator rendering quirks** (swift-snapshot-testing #736): offsets caused by the simulator, fixed only by pinning Xcode + macOS + sim versions everywhere.
- **System UI noise**: clock, battery, network, notifications → status-bar demo mode required.
- **Fonts / async loading** (Happo docs): late fonts = spurious diffs.
- **Baselines-in-git bloat + no review UI** (Maestro `assertScreenshot`, swift-snapshot-testing): reviewers can't see diffs in the PR without downloading artifacts.
- **Per-screenshot pricing punishes coverage** (Percy, Chromatic overages): teams cap screens to save money.
- **Platform lock-in**: Expo Simulators need EAS paid; Chromatic needs RN Storybook; Sentry needs Sentry.

> ⚠️ Gap in evidence: I did not find first-hand Reddit/Discord complaint threads. **Validation step 1 (§6) is to collect 20 real quotes** before believing any of the above is a buying pain.

---

## 2. The "afternoon AI clone" test

The bar: *could a competent dev with Claude Code / Codex reproduce it in one afternoon (~4h)?*

| Feature | Afternoon clone? | Why |
|---|---|---|
| CLI: `xcrun simctl io screenshot` + `adb screencap` + pixelmatch diff | **Yes, ~1h** | It's 3 shell commands and an npm package. |
| GitHub Action that uploads diffs as artifacts + comment | **Yes, ~1h** | Template-able. |
| Basic review web page (before/after/diff slider) | **Yes, ~2h** | Argos is MIT; Claude writes this in one pass. |
| MCP server wrapping capture + diff | **Yes, ~1h** | MCP SDKs make this trivial. Argent/agent-device already exist. |
| PR preview *link* (stream a sim) | **Yes-ish** | Appetize/Expo/Limrun already sell it. Not ownable. |
| **Determinism engine** (status-bar demo mode, fixed clock/locale/timezone, animations off, font preload wait, keyboard hide, sim/runtime pinning, settle detection, per-device masks) | **No — weeks to months** | Every rule is learned from a real flake. Value compounds with every customer app. |
| **Flake suppression with history** (per-screen noise model: a region that flickers in 3/10 baseline runs is auto-masked; perceptual + structural agreement required to flag) | **No** | Needs run history across many PRs. Data moat, not code moat. |
| **Semantic diff via accessibility tree** ("button label 'Save' → 'Submit'", "element 'Delete' missing", "tap target 28pt < 44pt", "text truncated") paired with pixel diff | **Partly** — a toy is an afternoon; one that is stable across iOS/Android/RN/Flutter tree shapes is not | Cross-platform tree normalization is the hard part. Also the token-cheap input agents need. |
| **Baseline lifecycle**: branch-aware baselines, merge-base resolution, approve-once-propagate, per-screen owners | **No — classic Chromatic/Percy depth** | Git edge cases (rebases, stacked PRs, squash merges) eat weeks. |
| **Team approval workflow + GitHub check runs** (required check, designer approves, audit trail) | **Clone in a day, trust takes months** | Switching cost comes from history + habit, not code. |
| **Video timeline** (scrub per-step frames, align with flow steps) | **Medium** | Useful for animations/transitions, which pixel diff can't judge. Nice-to-have, not v2 core. |
| **Self-host runner + managed upgrade path** with the same config | **No** | The integration surface (signing, sim runtimes, Tart images, queueing) is the work. |

**Conclusion:** the plain CLI fails the test. What passes is **determinism + history + semantic diff + workflow + distribution**. Note none of these are "features you demo in 30 seconds" — they are *reliability*. The pitch must be "**the mobile visual check you don't have to babysit**", not "screenshot diffs".

---

## 3. Stage economics (zero upfront Mac burn)

### 3.1 The rule that makes it work: **capture, never build**

| Job | Typical iOS minutes on M4 | Who runs it |
|---|---|---|
| Native build of an RN app (cold, no cache) | 15–25 | **Customer's existing CI** (EAS, Xcode Cloud, GHA). lookci takes the `.app` / `.apk` artifact. |
| Install + launch + run N flows + capture | **3–6** for ~20 screens | lookci runner |

If lookci builds, every PR costs ~$1.50–2.50 in Mac minutes on Stage 2 and a $49 plan dies at ~25 PRs. If lookci only captures, a PR costs **~$0.25–0.50**.

### 3.2 Stage 1 — BYO runner ($0/mo Mac cost)

- Runs on: customer's GHA `macos-*` runner, their laptop, or their self-hosted Mac Mini. Owner dogfoods on **their own Mac Mini** for journaly / pocketify / daytella.
- lookci SaaS cost = review portal + image storage + GitHub App only:
  - Hosting: Vercel/Cloudflare + Supabase/Neon free → paid tiers ≈ **$0–45/mo** until ~20 teams.
  - Images: Cloudflare R2 ($0.015/GB-mo, **$0 egress**). 20 screens × 2 platforms × ~300 KB WebP × 200 PRs/mo ≈ **2.4 GB/mo/team ≈ $0.04**. Dedupe identical images by hash → much less.
- Customer cost on GHA hosted macOS: ~$0.062/min (std) → a 5-min capture ≈ **$0.31/PR** on *their* bill. Self-hosted runners: free today (GitHub's proposed $0.002/min self-hosted fee was **postponed** after backlash — watch it).
- **Gross margin ≈ 95%+.** Pricing: free OSS self-host; **$49/mo Team** (hosted portal, history, check-runs, approvals); **$199/mo Pro** (SSO-lite, multiple apps, flake model, Slack).

### 3.3 Stage 2 — pay-per-minute managed capture (still $0 fixed)

| Provider | macOS M4 6 vCPU | Notes |
|---|---|---|
| GitHub hosted | $0.062 (std M1/Intel class), $0.102 (M2 Pro 5-core) | Simplest; not M4. |
| WarpBuild | **$0.08** (M4 Pro 6 vCPU), $0.16 (12 vCPU) | Per-second billing (per a comparison page). |
| Blacksmith | **$0.08** (M4 6 vCPU), $0.16 (12) | Flex scheduling −40%; 3,000 free x64-min. |
| Depot | ~$0.08 (8 vCPU, M4) | Verify current page. |
| Android | Linux x64 KVM runner (Blacksmith/WarpBuild/GHA large) ≈ $0.004–0.016/min | Android emu on Linux KVM is ~10× cheaper than Mac. |

Unit math (Team @ $49, 100 PRs/mo, iOS + Android, capture-only):
- iOS: 100 × 5 min × $0.08 = **$40**; Android: 100 × 5 × $0.01 = **$5** → $45 → **margin ≈ 8%.** ❌
- So Stage 2 managed capture **must be metered**: include e.g. 300 managed minutes in $199 Pro (cost ~$24 → ~85% margin), then **$0.15/min** overage (~45% markup). Team $49 = BYO runner only.
- Only turn Stage 2 on **when a paying customer asks for it.** It's a feature you sell, not a default.

### 3.4 Stage 3 — own M4 Mac Mini + Tart

- Hardware: Mac mini M4 16 GB / 512 GB now starts at **$799** (Apple dropped the 256 GB SKU, May 2026). 24-month amortization ≈ **$33/mo**; power + colo/home ≈ $10–60/mo.
- **Apple macOS license limits each Mac to 2 extra macOS VMs** (Tart can't exceed this legally) → **2 concurrent iOS captures per mini.** Also verify the macOS SLA leasing terms (single lessee, minimum lease period) for multi-tenant use — **legal check before Stage 3, not after.**
- Capacity: 2 lanes × 12 five-min runs/hr × ~720 hrs × 50% utilization ≈ **8,600 runs/mo per mini** for ~$50–90/mo all-in → **~$0.01/run** vs ~$0.40 on Stage 2.
- **Trigger:** metered Stage-2 Mac spend **> $150/mo for 2 consecutive months** AND MRR ≥ $1,500. Then buy one mini, keep Stage 2 as overflow/fallback. Ops risk (uptime, home ISP, macOS updates) is the real cost, not the $799.

---

## 4. MCP-native agent loop

**Principle:** lookci MCP is the *visual verdict + baseline memory*; device driving stays with Maestro / agent-device / Argent. Local-first: the daily loop runs on the dev's own simulator, **$0, no account**. Cloud adds team review and history.

### 4.1 Tools (minimal set)

| Tool | Returns | Token note |
|---|---|---|
| `lookci_capture({ platform, device?, screens? \| flows?, app_path? })` | `run_id`, per-screen status | Cheap. `screens` defaults to screens mapped to changed files (selective capture). |
| `lookci_diff({ run_id, against: "baseline" \| run_id })` | Per changed screen: **semantic diff text** (a11y-tree deltas), pixel-change %, flake score, image URIs (not inline) | **Text first.** ~1–3k tokens for a full app. |
| `lookci_screen({ screen_id, kind: "screenshot" \| "diff" \| "a11y" \| "frames" })` | One image or tree on demand | Agent pulls images only for flagged screens. |
| `lookci_audit({ run_id })` | a11y lint: missing labels, tap targets < 44pt/48dp, contrast, truncation, dark-mode breakage | Deterministic, no LLM. |
| `lookci_explain_intent({ screen_id, note })` | Attaches "this change is intended because…" for the human reviewer | Agent **cannot approve**. |
| `lookci_pr_status({ pr })` | CI capture result, reviewer comments | Closes loop on review feedback. |

**Hard rule: no `approve` tool for agents.** Otherwise agents "fix" failures by blessing new baselines (reward hacking). Humans approve in the portal or the GitHub check.

### 4.2 Daily loop (Claude Code / Codex / Antigravity — same MCP, same skill file)

```
agent edits UI code
  → lookci_capture (affected screens only, local sim)          ~1–3 min, $0
  → lookci_diff → read semantic text
       unexpected change?  → lookci_screen(diff) → fix code → recapture
       a11y regression?    → lookci_audit → fix → recapture
       intended change?    → lookci_explain_intent(note)
  → open PR (body auto-includes intended changes + before/after links)
  → CI runs the same capture on BYO/managed runner → GitHub check
  → human approves in portal → baselines promoted on merge
  → reviewer comments → lookci_pr_status → agent iterates
```

Ship it as: `npx lookci mcp` (stdio) + one **agent skill / AGENTS.md snippet** that tells the agent *when* to call capture (after any change under `src/screens`, `components`, `*.swift`, `*.kt` UI files). The skill is half the product: without it agents forget to look.

### 4.3 Why this is daily-driver, not "just CI"

- It answers the question agents can't answer today: "**did my change break a screen I didn't touch?**" Device drivers show *one* screen; lookci shows *all* screens vs a trusted baseline.
- Semantic diff is text → works with any model, cheap, and reviewable in the PR.

---

## 5. Risk audit

| Risk | Severity | Honest take | Mitigation |
|---|---|---|---|
| **Expo bundles visual review** into Simulators / Agentic CI | 🔴 High for Expo-only teams | They have distribution and the agent story already. | Don't target Expo-only teams first. Be the any-stack, self-hostable, deterministic option. Integrate *with* EAS build artifacts. |
| **Sentry Snapshots** gets bundled free for Sentry customers | 🔴 High | It already does upload → diff → GitHub check → approve. | Differentiate on capture + determinism + a11y semantic diff + agent loop + self-host. Offer `lookci` → Sentry upload adapter if needed (be the capture layer). |
| **"Why not Maestro + GitHub Actions?"** | 🟠 Medium | For a 1–2 dev team, that's genuinely enough. | That's the free OSS tier on purpose. Paid value = review UI, history, flake model, approvals, multi-platform matrix. If a team doesn't need those, they aren't the customer. |
| **Native build time** | 🟠 → 🟢 | Fatal if lookci builds. | Capture-only rule (§3.1). Accept EAS / GHA / Xcode Cloud artifacts. |
| **Apple licensing** (2 VMs/Mac; leasing terms) | 🟠 for Stage 3 | Caps per-mini density; multi-tenant hosting terms need a careful read. | Legal check before buying hardware. Stage 1–2 avoid the issue entirely. |
| **Simulator/Xcode churn** (yearly iOS, new runtimes break baselines) | 🟠 | Every September every baseline changes. | "Runtime upgrade" mode: re-baseline in one batch PR, diff old vs new runtime separately. This is a *feature*. |
| **Tart support risk** (team moved to OpenAI) | 🟡 | Could stagnate. | Stage 3 is months away; keep a plain `simctl` path working without VMs. |
| **Open-core license** | 🟡 | Too open = cloud clone; too closed = no stars, no job signal. | Proposal: CLI + capture + determinism + local diff + MCP = **Apache-2.0**; portal server = **FSL-1.1-ALv2** (self-host OK, can't resell; becomes Apache after 2 yrs); managed runners/SSO = closed. (Grill topic, round 2.) |
| **Two goals collide** (MRR vs 10/10 repo) | 🟡 | A great OSS repo can reduce willingness to pay. | Make OSS the *single-dev* experience; charge for the *team* experience. |
| **Solo-builder ops load** | 🟠 | Managed Macs = pager. | Stay Stage 1 until revenue forces otherwise. |

---

## 6. Validation before building v2 infra

| Step | Effort | Pass bar | Kill / pivot bar |
|---|---|---|---|
| 1. **Dogfood** on journaly + pocketify + daytella via own Mac Mini (BYO runner, Maestro flows) | 1–2 wks | < 2% flaky diffs over 50 runs; caught ≥ 1 real regression | Flake > 10% after determinism work → the core promise fails |
| 2. **Record 3 real PR demos** (agent breaks a screen it didn't touch → lookci catches → agent fixes; include **Swarm Review** multi-cursor replay on immutable PNG + a11y JSON for M2 portal teaser) | 2–3 days | Each demo < 90 s, real repo | — |
| 3. **Collect 20 pain quotes** (r/reactnative, r/iOSProgramming, Expo/RN Discords, X, mobile leads you DM) | 1 wk | ≥ 10 describe visual regressions reaching prod / review pain | < 5 → visual review is a vitamin |
| 4. **5 design-partner teams** on Stage 1 (you do setup for them) | 3–4 wks | ≥ 3 keep the check *required* after 2 weeks | Teams disable the check → noise problem |
| 5. **Pre-sell**: ask design partners for **$49/mo** (or annual LOI) | — | **≥ 3 paying** | 0 paying after 5 asks → re-position (maybe agent-only tool / job-cred project) |

**Stage 2 is unlocked only by step 5 + a customer asking for managed capture.** Not by a roadmap.

---

## 7. Sharpest unoccupied wedge (proposed positioning)

> **lookci — deterministic visual review for real mobile app screens. Runs on your Mac, any stack. Your coding agent checks every screen before you do.**

- vs Expo: any stack, self-hostable, deterministic baselines (not LLM verdicts).
- vs Sentry Snapshots: lookci *captures* (flows, not just uploads), semantic a11y diff, agent loop, self-host.
- vs Chromatic RN: no Storybook needed; real screens with real navigation.
- vs Percy / Maestro Cloud: flat pricing, BYO runner, no $250/device.

---

## 8. Open questions → grilling (Round 1 in chat)

Round 1 (frontier now): **ICP**, **capture-only rule**, **diff unit (flow-level + semantic)**.
Later rounds (depend on round 1): license split, pricing tiers, which device driver to adopt (Maestro vs agent-device), Stage-2 supplier, v1 code reuse, naming the paid features.

---

## Sources

- Expo pricing: https://expo.dev/pricing · usage pricing: https://docs.expo.dev/billing/usage-based-pricing.md · plans: https://docs.expo.dev/billing/plans.md
- Expo Simulators launch: https://expo.dev/blog/introducing-expo-simulators-cloud-simulators-built-for-agents · https://unite.ai/expo-opens-paid-plan-access-to-cloud-simulators-for-ai-coding-agents · https://fourweekmba.com/ai-expo-gives-claude-codex-cloud-simulators-at-6-an-hour/
- Expo MCP: https://docs.expo.dev/eas/ai/mcp.md · Argent: https://docs.expo.dev/agents/argent/ · Agentic workflows: https://docs.expo.dev/agentic-workflows/introduction.md · QA Swarm: https://docs.expo.dev/agentic-workflows/qa-swarm/ · https://expo.dev/blog/qa-swarm-expo-simulators-business-app
- Sentry Snapshots: https://docs.sentry.io/product/snapshots/ · https://docs.sentry.io/product/snapshots/integrating-into-ci/ · https://sentry.io/changelog/snapshots-is-now-in-open-beta · acquisition: https://sentry.io/about/press-releases/sentry-acquires-emerge-tools-to-enhance-its-mobile-app-monitoring-solution/
- Chromatic RN: https://chromatic.com/docs/react-native · pricing: https://chromatic.com/pricing · comparisons: https://argos-ci.com/blog/visual-testing-pricing · https://argos-ci.com/blog/percy-vs-chromatic-vs-argos · https://21st.dev/blog/chromatic-vs-design-bug-bot
- Percy / App Percy: https://www.browserstack.com/docs/app-percy/overview/plans-and-billing · https://www.g2.com/it/products/browserstack/pricing · https://www.vertice.one/vendors/browserstack · Maestro integration: https://www.browserstack.com/docs/app-percy/integrate/maestro
- Maestro: https://www.maestro.dev/pricing · https://makerstack.co/reviews/maestro-review/ · https://docs.maestro.dev/reference/commands-available/assertscreenshot · https://maestro.dev/blog/visual-testing
- Revyl: https://revyl.ai/pricing · https://stackpick.net/pricing/revyl/ · https://ycombinator.com/companies/revyl · https://revyl.ai/products/code-review-bot
- Limrun: https://limrun.net/ · https://www.ycombinator.com/companies/limrun · AgentCloud: https://mcpservers.org/servers/agentcloud-so
- Appetize: https://support.appetize.io/what-does-concurrent-session-mean · https://agentdeals.dev/vendor/appetize · https://www.g2.com/products/appetize-io/pricing
- Argos: https://argos-ci.com/pricing · https://argos-ci.com/md
- Paparazzi/Roborazzi: https://github.com/takahirom/roborazzi/ · https://xckevin.github.io/en/blog/android-compose-screenshot-testing-paparazzi/
- Flake evidence: https://www.github.com/oblador/loki/issues/441 · https://www.github.com/pointfreeco/swift-snapshot-testing/issues/736 · https://docs.happo.io/docs/spurious-diffs · https://docs.emergetools.com/docs/reducing-flakes
- GitHub Actions pricing: https://docs.github.com/en/billing/reference/actions-runner-pricing · self-hosted fee postponed: https://www.techzine.eu/news/devops/137396/github-bends-to-criticism-and-delays-paid-self-hosting-of-runners/ · https://www.theregister.com/2025/12/17/github_charge_dev_own_hardware/
- WarpBuild: https://docs.warpbuild.com/ci/cloud-runners · Blacksmith: https://docs.blacksmith.sh/blacksmith-runners/overview · Depot: https://depot.dev/docs/github-actions/runner-types.md
- Tart: https://www.github.com/cirruslabs/tart/blob/main/LICENSE · https://macstadium.com/blog/cirrus-labs-is-joining-openai · https://computingforgeeks.com/install-tart-macos-linux-vms-apple-silicon/
- Mac mini price: https://www.macrumors.com/2026/05/02/apple-just-raised-mac-mini-starting-price/
