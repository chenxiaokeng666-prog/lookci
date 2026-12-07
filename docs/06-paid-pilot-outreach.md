# lookci paid-pilot outreach

Decisions [D1, D5, D14 and D18](02-decision-log.md) set the audience, Team price, launch order, and evidence threshold.

## 1. Choose 10–20 teams

- Bare React Native or native Swift/Kotlin teams with 3–20 mobile developers and a designer or PM who reviews UI. Prioritize teams that run Maestro or can describe a visual regression they recently shipped.
- Recruit the first pilot from teams with an iOS app and a Mac runner. Log Kotlin-only teams for Android follow-up. The current capture runner targets iOS Simulator.
- Find teams through r/reactnative, React Native and Expo Discords, X, GitHub organizations with Maestro flows, and companies hiring React Native developers. In community threads, reply where someone has asked about this problem.
- Exclude solo indies and teams whose mobile review workflow depends on paid Expo EAS. Confirm who owns the PR check and can agree to the price.

## 2. Outreach copy

### Cold DM on X or LinkedIn

> Do small layout regressions still slip through your mobile PRs? I'm testing lookci with teams that already run Maestro. The pilot covers one iOS app on your Mac runner and a visual PR check for the flows you choose. Would you run a 2-week paid pilot at $49/mo, cancel anytime? A yes means you'd pay if it earns a permanent required check. Billing starts after pilot validation.

### Discord or Reddit reply

> Screenshot diffs stop being useful when reviewers have to hunt for the changed screen. I'm testing a visual PR check that starts from your team's existing Maestro flows. The pilot covers one iOS app on your own runner. Would you run a 2-week paid pilot at $49/mo, cancel anytime? Billing starts after pilot validation.

### Warm intro

> [Name] mentioned your team still catches some UI regressions by hand. I'm testing lookci on one iOS app and a few Maestro flows, using your Mac runner. The goal is to see whether the visual check earns a permanent place on PRs. Would you run a 2-week paid pilot at $49/mo, cancel anytime? Billing starts after pilot validation.

## 3. Owner-recorded demo, 75 seconds

Use **Journaly → Performance** for the first take. On the same iOS simulator, build and install the good app, capture the Performance flow, and accept that baseline as a human. Ask your coding agent to make one intentional test edit that moves the stats grid down. Rebuild and install the changed app, keeping the simulator, appearance, and flow the same. Capture the changed run. Have the agent undo the edit, rebuild and install, and capture again. Record the fix only if the final diff verifies it. Use demo account data.

**Locally verified fallback.** The repo contains the [Journaly capture](../site/public/screens/performance-light.webp) and the [staged edit](../site/public/screens/performance-light-pr.webp). The [workbench source](../site/src/components/DiffWorkbench.astro) records their origin. Convert both assets to PNG, put them in separate runs in a temporary lookci store under one fingerprint with the same placeholder tree, and accept the original in that store. On December 7, the CLI reported **CHANGED** for the staged edit, created the local HTML review, and returned **unchanged** for a replay of the original. Label the shot **Saved Journaly capture · staged change**. The fixture demonstrates pixel comparison. Record a live run for app recapture or semantic finding claims.

| Time | Shot and on-screen text | Voice-over | M1 fallback |
|---|---|---|---|
| 0:00–0:08 | Good Journaly Performance, then the source edit that moves its stats grid down. **One mobile PR · one screen** | “This Journaly change moved the Performance stats grid. It's the kind of shift that's easy to miss in a code review.” | Show the two saved captures with **Staged change**. |
| 0:08–0:22 | On the changed build, run `lookci capture --screens performance`, then `lookci diff`. Cut capture wait. **Same Maestro flow · accepted baseline** | “lookci runs the same Maestro flow and compares the new capture with the baseline I accepted.” | Show the Maestro flow, then `lookci diff --run <edited-run>` over the saved fixture. Put **Capture replay** on screen. |
| 0:22–0:35 | Open `lookci review`. Hold baseline, current and red diff long enough to see the grid shift. **Performance · CHANGED** | “Performance changed. The side-by-side view shows where the grid moved.” | Use the local HTML from the fixture. Omit the percentage because the images were cropped and encoded for the site. |
| 0:35–0:50 | Show the coding agent reverting the edit, then the fresh capture and diff. **New capture · unchanged** | “My coding agent restores the spacing. I run the flow again and check that the diff clears.” | Use the stored original. On-screen **Baseline replay**. Say “Replaying the original produces an unchanged result.” |
| 0:50–1:06 | **M2 PREVIEW** throughout. Show a required GitHub PR check, the diff in the portal, and the human approving it. | “The pilot is designed to make this a required PR check and let the reviewer approve the visual change.” | Show the local HTML and, on a separate intended change, the human running `lookci accept`. Say “I review the captures and accept the intended baseline.” |
| 1:06–1:15 | **One iOS app · your Mac runner · two weeks** | “Would you try it for two weeks and pay $49 a month if it earns a permanent required check? Reply ‘pilot.’” | Same. |

### 40-second fixture cut

| Time | Shot and on-screen text | Voice-over |
|---|---|---|
| 0:00–0:07 | Saved Journaly Performance and the staged edit. **Saved capture · staged change** | “The stats grid moved down on Journaly's Performance screen. Would you spot it in the PR?” |
| 0:07–0:17 | Show the Maestro `takeScreenshot: performance` step, then run `lookci diff` on the saved edited capture. **Maestro capture replay · CHANGED** | “A Maestro flow names the screen. I'm replaying the saved capture against its accepted baseline.” |
| 0:17–0:28 | `lookci review` shows baseline, changed frame, and red overlay. Show the original replay returning `unchanged`. **Local lookci review** | “The local diff shows where the grid moved. Replay the original, and the diff clears.” |
| 0:28–0:40 | **Two-week PR review pilot · one iOS app · your Mac runner** | “If visual review earns a permanent required check on your team, would you pay $49 a month? Reply ‘pilot.’” |

If Swarm appears in an edit, keep **Swarm Preview** visible. Copy, A11y, Pixels, and Layout are checkers. The customer's coding agent would inspect their findings, make any source edit, and recapture. The displayed patches are examples. Baseline acceptance is a human action.

## 4. Pass or fail

- **Paid commitment.** A person who can approve spend accepts $49/month in writing under the two-week pilot terms. Record their exact condition. A general expression of interest does not count.
- **Required check retained.** The repository owner confirms the visual review check stayed required for 14 consecutive days and ran on at least one eligible PR during that period. Track the start and end dates.
- **Pass.** At least three of the 10–20 teams commit to the paid pilot **or** at least three keep the PR check required for two weeks. This clears the evidence gate to turn on Stripe. Charge after three teams keep the check required, as set in D14, and with each customer's consent.
- **Fail.** If neither count reaches three, revisit the target segment or price before building more paid features. Count each team once within each signal. Keep the two totals visible even if the same team qualifies for both.

| Team | Channel | Date | Reply | Objection | $49 commitment | Required check start/end | Outcome |
|---|---|---|---|---|---|---|---|
| [Team] | [Channel] | [Date] | [Exact reply] | [Reason] | [Yes / no / pending] | [Dates and eligible PR] | [Pilot / follow-up / closed] |

## 5. Objection answers

| Objection | Reply |
|---|---|
| “We'll just store screenshots in git.” | “If reviewers can reliably find the right baseline and changed region in git, keep it. The pilot tests whether a named Maestro capture and one PR check make review easier for your team.” |
| “Expo or Sentry already does this.” | “If your current setup already surfaces the right changes in PRs and your reviewers use it, I'd keep it. This pilot is for teams that want to try visual PR review from their own Mac runner and Maestro flows.” |
| “$49 is too much for us.” | “The local CLI and MCP are free. I'd only ask you to pay for the team workflow if it earns a permanent required check.” |
| “We don't use Maestro.” | “The current pilot needs a Maestro flow and an iOS simulator build. If you want to try it, start with a single flow that reaches one screen. If adding Maestro is out of scope, this pilot isn't a fit.” |
