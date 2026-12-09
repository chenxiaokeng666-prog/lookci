# 05 — lookci v2 Spec (M1 detail, M2 shape)

> Signed off 2026-12-07 (owner: "do it for me"). Traces to `02-decision-log.md`. **M1 = local OSS (CLI + MCP)** is specified in full; M2 (portal) sections fix the shape so M1 doesn't paint us into a corner.

## 1. Baseline resolution (D8)

### 1.1 Identity

- A **capture** = `(app, platform, fingerprintId, screen, appearance) → png + a11y tree`.
- Screen key = `<takeScreenshot name>` or `<name>@dark` when more than one appearance is captured.
- **Approvals are content-addressed:** an approval is `(app, fingerprintId, screenKey, pngSha256)`. It never refers to a commit. This is what makes rebases, squash merges and force-pushes free: same pixels → same hash → still approved.

### 1.2 Local mode (M1)

| Path | Holds |
|---|---|
| `.lookci/runs/<runId>/` | `run.json` (fingerprint, screens, createdAt, `partial`, `complete`), `<screen>.png`, `<screen>.a11y.json`, `diffs/<screen>.png`, `masks/<screen>.png` (red change mask for the review page, §3.7), `intent.json`, `review.html`, `decision.json` (the human's Accept/Decline from `review --serve`, §3.7). The default run is the newest run, and it must have finished: when it has `complete: false` (capture crashed or still running) or an unreadable `run.json`, commands without a run id fail instead of falling back to an older run. |
| `.lookci/baselines/<fingerprintId>/` | accepted `<screen>.png` + `.a11y.json` |

- **Batches (D25):** a capture over several devices or variants makes one run per combination. Each `run.json` carries `batch` (a run-id-shaped timestamp taken before the first run, so it sorts before its members) and `batchSize` (planned runs). The "latest capture" is the newest run, plus every run with its `batch`; it is usable only when all `batchSize` runs exist and finished, so a failed device never lets a gate pass on the rest. A capture of one combination has no `batch`.
- Baseline = whatever is in `baselines/<current fingerprintId>/`. Accepting a full run also removes baselines of screens the flows no longer define.
- Only a human writes baselines: `lookci accept`, or Accept in `lookci review --serve` (D27). No MCP tool does (D11). ⚠️ An agent with shell access *can* run `lookci accept` or post to the served page; local mode is a convenience, **CI + portal is the enforcement point.** The agent skill tells agents never to run it.
- `.lookci/runs/` is gitignored; `.lookci/baselines/` is gitignored in M1 too (M2 moves baselines to the portal; teams who want them in git can un-ignore).

### 1.3 Portal mode (M2)

- **PR run** at head `H`, base branch `B`: baseline = latest *accepted* run on `B` whose commit is the merge-base `M = merge-base(B, H)` or its nearest first-parent ancestor with a run (search ≤ 50 commits; none → "no baseline", check = neutral).
- **Stacked PR** (base is another feature branch): same rule; `B`'s pending approvals count as accepted for the child.
- **Promotion:** every push to the default branch runs capture. A screen there is auto-accepted if its hash equals the previous baseline **or** an approved hash from the PR that produced the commit (GitHub `pull_request.closed` + `merged` gives the merge commit). Anything else is marked *unreviewed on main* and shows in the portal.
- **Fingerprint change** (new Xcode/iOS): no baseline for the new `fingerprintId` → check = neutral "re-baseline needed" (never a red failure). One PR accepts the whole new set.

## 2. Determinism rules (D9) — iOS mechanics

| # | Rule | Mechanism | Status |
|---|---|---|---|
| 1 | Status bar | `xcrun simctl status_bar <udid> override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100`, plus status-bar sibling stripping in `src/maestro-hierarchy.ts` (iOS still emits the live wall clock in the a11y tree) | Verified (S1) |
| 2 | Locale / appearance | `simctl spawn <udid> defaults write -g AppleLanguages -array <lang>` + `AppleLocale -string <locale>`; `simctl ui <udid> appearance light\|dark` | Verified (S1) |
| 2b | Timezone | No simulator-level switch exists (inherits host macOS timezone) | Out of config (verified S1) |
| 3 | Animations | `ReduceMotionEnabled` via `simctl spawn defaults write com.apple.Accessibility`; flows should `waitForAnimationToEnd` before each `takeScreenshot` | Verified (S1) |
| 4 | Keyboard | Flow author adds `hideKeyboard`; `lookci` warns when a segment's last input command isn't followed by it | Lint: M1.1 |
| 5 | Settle | lookci takes `simctl io screenshot` every 250 ms until 2 consecutive frames match (masks applied), max 8 tries; never-stable → screen marked `unstable` | Implemented |
| 6 | Fingerprint | `{platform, device, runtime, xcode, macos, arch}` → sha256 → 12-char `fingerprintId`; baselines are stored per id so cross-fingerprint compares can't happen | Implemented |
| 7 | Masks | `determinism.masks: [accessibilityId]` → element frame (points) × image scale → rect painted identically in both images before diffing | Implemented |
| 8 | 3-sample | Re-run flows owning changed screens 2 more times; a screen whose samples differ from each other = `flaky`, not `changed` | **M1.1** (settle `unstable` flag covers part of it today) |

### 2.1 Android mechanics (D21, spike S2 on `Journaly_Dev`, API 36, Maestro 2.13.0)

`lookci capture --platform android` (default: the only platform in `lookci.yml`, else `ios`). All verified in [`09-spike-s2-android.md`](09-spike-s2-android.md); `src/android.ts` builds the argv, `src/capture.ts` runs it through the injected `Exec`.

| # | Rule | Mechanism | Status |
|---|---|---|---|
| 0 | Device | Find an online `emulator-*` serial whose `adb emu avd name` equals `device.android.avd`; none → spawn `emulator -avd <avd> -no-window -no-audio -no-boot-anim -timezone <tz>` detached, wait for `sys.boot_completed`. Never by "the only emulator". | Verified (S2) |
| 1 | Status bar | SystemUI demo mode: `settings put global sysui_demo_allowed 1`, then `am broadcast -a com.android.systemui.demo -e command enter\|clock -e hhmm 0941\|battery …\|network …\|notifications -e visible false`. Applied **after** appearance: a night-mode change drops demo mode. The status bar window is also stripped from the tree (its height becomes the tree's top inset) | Verified (S2) |
| 2 | Locale / appearance | `cmd locale set-app-locales <package> --locales <bcp47>` (per app, next launch); `cmd uimode night yes\|no` | Verified (S2) |
| 2b | Timezone | `device.android.timezone` (default `UTC`): `-timezone` at boot and `cmd alarm set-timezone <zone>` on a running emulator (no root). In the fingerprint | Verified (S2) |
| 2c | Font scale | `device.android.fontScale` (default 1): `settings put system font_scale`. In the fingerprint | Verified (S2) |
| 3 | Animations | `settings put global window_animation_scale\|transition_animation_scale\|animator_duration_scale 0` when `reduceMotion` | Verified (S2) |
| 5 | Settle | `adb shell screencap -p` + `adb pull` per frame (exec returns text, so no `exec-out`) | Verified (S2) |
| 6 | Fingerprint | `{platform: android, device (AVD), api, image (ro.build.fingerprint), abi, density, fontScale, tz}`; ids never collide with iOS ones, so an Android run is never compared with an iOS baseline | Implemented |
| 7 | Masks | `resource-id` / Compose `testTag` → dp frame × (PNG width ÷ screen dp width) | Verified (S2) |

Android tree (`src/maestro-hierarchy.ts`): Maestro's `inspect_screen` has `ui_schema.platform: android`, bounds in **px**, `cls` and `clickable`. Frames become **dp** (`px × 160 ÷ density`, density from `wm density`); roles come from the widget class (`Button`→`button`, `EditText`→`textfield`, `CheckBox`/`RadioButton`→`checkbox`, `Switch`→`switch`, `SeekBar`→`slider`, any other clickable→`button`, `TextView`→`text`). Windows whose first resource id is `com.android.systemui:` are dropped; the root carries `platform: "android"` and `insets` (status bar from the SystemUI window, gesture bar 24 dp: it is not in the tree).

### 2.2 Device × variant matrix and resource limits (D25)

`device.ios` / `device.android` take a name, a list of names, or the object form (`name` / `avd` may be a list too; `runtime`, `timezone` and `fontScale` apply to every device). `variants` (default none) adds whole-run captures per device, next to the plain run:

| Variant | iOS | Android | Run |
|---|---|---|---|
| `largeText` | `simctl ui <udid> content_size accessibility-extra-extra-extra-large` (AX5; the other runs reset it to `large`) | `font_scale 1.3` (also the fingerprint's `fontScale`) | `determinism.appearance` as configured |
| `dark` | `simctl ui <udid> appearance dark` | `cmd uimode night yes` | dark only, keys without `@dark` |

The variant is a fingerprint field (absent on plain runs, so existing ids are unchanged); the device name already is one. A cross-device or cross-variant compare therefore never happens.

**Capture order.** Devices strictly one at a time, in config order: boot headless (only if not already running) → pin determinism → install → one run per variant (plain first) → **shut the device down if lookci booted it** (`simctl shutdown`; `adb emu kill`, waiting until adb no longer lists it) → next device. A device the owner already had running is used and left running. A second device is never booted while one lookci booted is still up: if a shutdown fails, the remaining devices fail with "not booted, `<device>` is still up". Captures inside one process queue (an agent calling `capture` twice at once). Across processes this is not enforced (`shortcut` in `src/capture.ts`).

**Runs.** One run per (device, variant), tied by `batch` (§1.2). `capture` returns the first run at the top level and `runs` with every run's id and label (`iPhone 17e`, `iPhone 17e · largeText`). `capture --device <name> --variant <default|largeText|dark>` (MCP: `device`, `variant`) narrows the matrix, so a fix loop recaptures one combination.

**`diff`, `review`, `audit`, `accept` with no run id** cover every run of the latest capture, one `## <device> [· variant] (run <id>)` section each; with one run the output is unchanged. `runId` selects a single run. `screen`, `explain_intent` and `review`'s `verdicts` take a `runId` (the section headers print it); `screen` without one reads the newest run. `diff --json` keeps its flat `{runId, results}` for one run and returns `{runs: [...]}` for a batch. `accept` with no `--run` accepts the whole batch, each run into its own fingerprint's baselines, **all or nothing**: every run, and every `--screen` key against each run, is checked before any baseline is copied or removed; a key a run lacks fails the command and changes nothing. In a `dark` variant run every screen is dark and stored as `home`, so there `--screen home@dark` names that same screen (a plain run with two appearances stores it as `home@dark`); one `--screen` list therefore fits a whole batch.

**Timeouts** (`lookci.yml` `timeouts`, seconds; `CaptureDeps` overrides in ms): `exec` 60 for every `simctl`, `adb`, `git` call; `boot` 240 for `simctl boot`/`bootstatus`/`install`, `adb install`, the emulator appearing and finishing its boot; `flow` 300 for each Maestro step and the Maestro start. The real exec kills the process; the capture also stops waiting on a call that ignores its limit. On a timeout or any error: Maestro is closed, the device's settings are put back (iOS appearance and text size; Android font scale, night mode, app locale, demo mode and `sysui_demo_allowed`, read before the first pin), Maestro's driver is terminated and its port 22087 waited free (so a simulator the owner booted does not block the next device), the device lookci booted is shut down, and that device's remaining combinations are skipped. An emulator that never appeared in adb is killed as a whole process group. The other devices still run, and `capture` then fails with `Capture failed for N of M combination(s)`, N counting every uncaptured combination (each skipped one is listed), and the runs it kept. A batch missing a run is not usable (§1.2) until recaptured.

## 3. Semantic diff format (D3, D11)

### 3.1 Normalized tree (platform-neutral)

```ts
type A11yNode = {
  role: string;          // lowercase: button, text, image, textfield, switch, link, tab, cell, other…
  label?: string;        // what a screen reader says
  id?: string;           // accessibilityIdentifier / resource-id / testID
  value?: string;
  frame: { x: number; y: number; width: number; height: number }; // points
  children?: A11yNode[];
};
```

Platform adapters (Maestro hierarchy on iOS after S1; Android in v2.1) map into this. The diff engine never sees raw platform trees.

### 3.2 Matching

Flatten to *meaningful* elements (has `label`, `id` or `value`, or an interactive role). Match in passes; each element matches at most once:

1. same `id` →
2. same `(role, label)`, in document order →
3. same `role`, frame centers ≤ 24 pt apart.

Unmatched before = **removed**, unmatched after = **added**. Matched pairs report changed fields: `role`, `label`, `value`, `frame` (> 2 pt move or resize).

### 3.3 Text output (what agents read)

```
settings  CHANGED  pixels 3.20%  (2 semantic)
  ~ button "Save" → "Submit"  [id save]
  - text "Last synced 2m ago"
  ↕ 6 elements shifted (0, +44)
profile   unchanged
onboarding-2  NEW (no baseline)
```

- Moves with the same `(dx, dy)` affecting ≥ 3 elements collapse into one `↕` line (a banner pushing a list down is one change, not twenty).
- Images are never inline in `diff` output; agents fetch them with the `screen` tool.

### 3.4 Audit rules (deterministic, no LLM)

| Rule | Fires when |
|---|---|
| `missing-label` | interactive element with no label (and no value for text fields) |
| `small-target` | interactive element smaller than 44×44 pt (iOS) or 48×48 dp (Android; 32 dp when it touches a screen edge, per Google ATF) |
| `truncated` | label ends with `…` or `...` |

Interactive roles: `button, link, switch, checkbox, textfield, slider, tab, menuitem, cell`. Note (S1): Maestro 2.13.0 on iOS omits `elementType`/`clickable` from view hierarchies, exposing `hintText` (`textfield`) and `value`; `truncated` runs on all elements and `missing-label`/`small-target` run on text fields today (full iOS button/switch roles arrive via Maestro updates or an optional XCUITest role supplement in M1.1). On Android the roles are complete (S2), so all three rules run on every element.

### 3.5 Review checks (D17, D21)

`review` runs these over one stored capture. Severity `suggest` (taste) sorts after `info` and is never a failure (D20). Geometry rules read leaf elements (no children) so a container never doubles its contents; frames are points (iOS) or dp (Android, `platform: "android"` on the tree root). Thresholds and limits per rule are in [`docs/audit.md`](audit.md).

| Check | Concern | Severity | Fires when |
|---|---|---|---|
| `a11y` | slop, overflow | error / warn | the §3.4 audit rules |
| `copy` | slop | warn | the same text stacked twice |
| `layout` | overflow | warn | a left edge 2–8 pt off its siblings |
| `pixel` | pixel | info / warn | changed regions vs the baseline |
| `insets` | top, bottom | warn | a text or control lies entirely in the top 47 pt or bottom 34 pt of a screen ≥ 800 pt tall (iOS); on Android, in the measured status bar (from the SystemUI window) or 24 dp gesture bar, on any height |
| `clipped` | overflow | warn | a leaf extends > 2 pt past its labelled parent, or past the screen's left/right edge |
| `overlap` | top, bottom | warn | sibling controls intersect by > 2 pt on both axes and > 16 pt² |
| `contrast` | slop | warn | text/background luminance ratio < 4.5:1 (< 3:1 when the frame is ≥ 22 pt tall or interactive) |
| `emoji-icon` | slop | suggest | a label that is only emoji |
| `placeholder-copy` | slop | warn | Lorem ipsum, John/Jane Doe, TODO, `@email.com`-style stub address, Untitled, undefined/null/NaN, `$0.00` on 3+ elements |
| `vague-error` | slop | suggest | "Something went wrong", "An error occurred", "Error" alone |

Region concerns (D21) pick the checks their agent reads: `top` = insets, overlap; `bottom` = insets, overlap; `overflow` = clipped, layout, a11y (truncated); `pixel` = pixel; `slop` = contrast, a11y, copy, emoji-icon, placeholder-copy, vague-error. Agents split `insets`/`overlap` findings by rect: top if it starts in the upper half, bottom otherwise.

### 3.6 Config (`lookci.yml`, trust boundary: strict schema, unknown keys are errors)

Fields beyond the capture settings (`examples/lookci.yml` lists all of them):

| Field | Default | Meaning |
|---|---|---|
| `app.ios` / `app.android: { apk, package }` | none | At least one platform is required, and each needs its `device.*`. `package` is the application id (used for the per-app locale). |
| `device.ios` / `device.android` | none | D25 (§2.2): a name, a list of names, or `{ name \| avd: name or list, runtime?, timezone, fontScale }`. Several devices are captured one at a time. |
| `variants` | `[]` | D25: `largeText` and/or `dark`; one extra run per device each (§2.2). |
| `timeouts: { exec, boot, flow }` | `60`, `240`, `300` | D25: seconds before a command, a boot, or a Maestro step is abandoned and the device lookci booted is shut down (§2.2). |
| `device.android: { avd, timezone, fontScale }` | `UTC`, `1` | `avd` is the name from `emulator -list-avds`. Every value reaches `adb shell` or the emulator argv, so each is allow-list validated. |
| `mode` | `yolo` | D20. `yolo`: the agent implements every fix and re-reviews (≤ 3 loops). `review`: one screen at a time, the human picks. Read by the swarm skill; lookci itself never fixes or accepts. |
| `style.allow` | `[]` | Names a project owns as brand choices. An entry equal to a check name (e.g. `emoji-icon`) drops that check's findings from `review` (CLI and MCP). Other names (e.g. `gradient`) are for the swarm's taste verdicts and are not validated here. |

### 3.7 Review page (D26)

`lookci review` writes `runs/<runId>/review.html`: one self-contained file (inline CSS/JS, screen data as escaped JSON, images as relative paths), offline, light and dark (system default, toggle remembered per browser). The generator `reviewPage(run, screens)` in `src/viewer.ts` is pure; `cli.ts` gathers the images, frames and masks.

- **List:** screens sorted changed → new → missing → unchanged (then by name), each with status and changed %. `j`/`k` or `↑`/`↓` move; the URL hash holds the current screen.
- **Main view:** Baseline | Changes. Changes = current capture dimmed, changed pixels in red from `masks/<screen>.png` (written by `changeMask`, only for same-size changed screens). `s` toggles a swipe slider (`←`/`→` move it). Between the panes a gutter of red bands, one per changed row range; a click scrolls both panes there.
- **Zoom:** panes share zoom and scroll. Fit (`0`), 1:1 (`1`), `+`/`-`, ctrl-wheel, drag to pan, fullscreen (`f`).
- **Changes panel:** the §3.3 semantic lines; hover, focus or click one to frame its element on both panes (pt × pixel scale). `determinism.masks` show hatched on both panes.
- **Swipe:** in swipe mode, drag the line or tap anywhere on the image to move it (mouse, pen or touch).
- **Served (`--serve`, D27):** the CLI serves the page on `127.0.0.1:<random port>` and waits. Per screen, Accept (`a`) or Decline (`d`, with a note); Send posts `{accept, decline:[{screen, note}]}` to `/decide` with the page's token. The server checks Host, Origin, token, size (64 KB) and screens, applies accepts like `lookci accept --screen`, writes `decision.json` `{decidedAt, accepted, removed, declined}`, prints one line per screen (`accepted: s`, `removed baseline: s`, `declined: s — note`) and exits 1 on any decline, else 0. Only image paths on the page are served. One run per call (`--run` on a matrix capture). The checks guard against other web pages, not local processes: like `lookci accept`, a decision posted here is trusted to be the human's (D3).
- **Offline accept stays CLI (D11):** per-screen checkboxes (`x`) build `lookci accept --run <id> [--screen a,b]`, copied with `c`. The page never writes files.
- All screen text reaches the DOM as text nodes or attributes, never HTML.

## 4. MCP tools (D11)

Server: `lookci mcp` (stdio). Names are short; clients namespace them (`mcp__lookci__diff`).

| Tool | Input | Output | Ships |
|---|---|---|---|
| `capture` | `{ screens?: string[], affectedSince?: string, platform?: "ios" \| "android", device?: string, variant?: "default" \| "largeText" \| "dark" }` | run id (one run per device × variant, §2.2) + per-screen settle status | M1 |
| `diff` | `{ runId?: string }` (default: every run of the latest capture, which must have finished, §1.2) | §3.3 text | M1 |
| `screen` | `{ screen: string, kind: "current" \| "baseline" \| "diff" \| "a11y" \| "annotated" \| "compare", runId? }` | PNG image content, or tree JSON. `annotated` = current PNG with each `review` finding boxed and numbered in `formatReview` order; `compare` = baseline (with its findings) \| arrow \| current (green checks on fixed findings), a tool error when there is no baseline (D20) | M1 |
| `audit` | `{ runId? }` | §3.4 findings as text | M1 |
| `review` | `{ runId?, screens?, checks?, verdicts? }` | 11 checks (§3.5): one line per finding with rect in pt (docs/06-ux-cases.md, D17, D21). `verdicts[].concern` is `top`, `bottom`, `overflow`, `pixel` or `slop` (D21). `screens`/`checks` slice it; `verdicts` stores swarm verdicts, listed as `cached` lines while the screen's PNG + tree + baseline + masks hash is unchanged (D19) | M1 |
| `explain_intent` | `{ screen: string, note: string, runId? }` | ack; note stored in `intent.json`, shown in review HTML and later the PR | M1 |
| `pr_status` | `{ pr: number }` | portal check state + reviewer comments | **M2** (no stub in M1: dead tools waste agent tokens) |

No `accept`/`approve` tool, ever.

`lookci init --agents-md` (plan C1, docs/08) appends a short section, opened by the marker `<!-- lookci:agents-md -->`, to `CLAUDE.md` when it exists and does not import `@AGENTS.md` (Claude Code reads only `CLAUDE.md`), else to `AGENTS.md`. It tells the repo's agent to run capture → diff → review after UI changes, fix `error`/`warn` findings (≤ 3 loops), call `explain_intent` for intended changes and never run `accept`. A file that already has the marker is left unchanged. Plain `init` never writes it and never prompts (agents run it in pseudo-terminals), it only prints a tip; with the flag, an existing `lookci.yml` is not an error.

## 5. GitHub App + check runs (M2, D12)

- **Permissions:** `checks: write`, `pull_requests: read`, `contents: read`, `metadata: read`. Optional `pull_requests: write` for one summary comment (off by default).
- **Check conclusions:**

| State | Conclusion |
|---|---|
| No changes, or every change approved | `success` |
| Changes awaiting review | `action_required` (link to portal) |
| No baseline / fingerprint changed | `neutral` ("re-baseline needed") |
| Capture error (app crash, flow failure) | `failure` with the failing segment's log |

## 6. Self-host packaging (M2, D12)

- One image `ghcr.io/ychetra/lookci-portal`, env: `DATABASE_URL`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `PUBLIC_URL`.
- `docker-compose.yml`: portal + `postgres:17` + an S3-compatible store. ⚠️ MinIO is AGPL; offer SeaweedFS/Garage as alternatives in docs and let teams point at real S3/R2.
- Migrations run on boot. Images content-addressed (`sha256` keys) → dedupe across runs.

## 6b. Swarm Review — Multi-Cursor Live Inspection Canvas (M2 Portal UX & Demo Plan, D16)

> Scoped strictly to **M2 (portal UX) & launch demo videos**. Never blocks M1 CLI or the 50-run stability gate.

### Architecture (fast, zero device contention)
1. **Single-stream capture per device:** `lookci capture` runs over one warm `maestro mcp` session (`run` + `inspect_screen`), or shards across multiple simulators in CI — **never** multiple agents/cursors fighting over one live simulator.
2. **Parallel specialist fan-out over immutable artifacts:** Once each screen's PNG + normalized Maestro bounding-box JSON lands, fan out 3–4 specialist checkers in parallel over the static artifacts:
   - `A11y / Tap Targets` (missing labels, `< 44×44 pt` targets)
   - `Layout / Truncation` (overflow, shifted groups, `…` / `...` truncation)
   - `Pixel Diff / Icons` (changed pixel regions, icon/contrast regressions)
   - `Copy / Localization` (label diffs, missing/broken strings)
3. **Structured streaming event contract:** Each checker streams findings over SSE/WebSocket as:
   ```ts
   type InspectionEvent = {
     agent: "a11y" | "layout" | "pixel" | "copy";
     rect: [x: number, y: number, w: number, h: number]; // points, scaled onto screen
     crop?: string; // optional cropped PNG ref for offending element
     severity: "info" | "warn" | "error";
     note: string;
   };
   ```

### Premium UX ("Figma multiplayer for AI QA")
- **Live runs:** 3–4 calm, labeled cursors glide smoothly to each real `rect`, draw a crisp crop marquee around the offending icon/label/card, and drop an anchored severity pin as events arrive.
- **Anti-gimmick guardrails:**
  - **Zero artificial delay** — never sleep or pad fast checks for theater.
  - **Completed runs render all pins instantly** on open, with an optional **`▶ Replay`** toggle for demos, async PR walkthroughs, and social clips.
  - **Real defects only** — cursors only box verified diffs/audit findings, never noisy decorative scanning.
  - **Deterministic gate unchanged (D3/D11):** Swarm Review visualizes findings and accelerates human review; humans still own `accept`/approval.

### Brand & integration marks (landing page, docs, portal)
- **Official SVG logos only:** Always use official/original brand SVGs (Anthropic/Claude, OpenAI/Codex, Gemini/Antigravity, Cursor, GitHub, Maestro, Apple, Android) sourced from official brand kits, `svgl.app`, or `simple-icons` — never hand-drawn knockoff SVGs or generic emoji/placeholder icons. Keep proportions exact, clean monochrome or official brand palette, and consistent clear space.

## 7. M1 repo layout

```
src/a11y.ts        normalized tree, diffA11y, auditA11y        (pure)
src/pixel.ts       PNG diff with masks                          (pure)
src/report.ts      §3.3 text                                    (pure)
src/viewer.ts      review.html generator (§3.7)                 (pure)
src/config.ts      lookci.yml parse + validation                (trust boundary)
src/fingerprint.ts fingerprint + id                             (pure)
src/flow.ts        split Maestro flow at takeScreenshot         (pure)
src/ios.ts         simctl argv builders + device pick           (pure)
src/android.ts     adb / emulator argv builders + parsers       (pure)
src/settle.ts      settle loop                                  (pure, injected camera)
src/store.ts       .lookci runs/baselines, compare              (fs)
src/maestro.ts     persistent `maestro mcp` stdio session (D15) (needs Mac + Maestro)
src/maestro-hierarchy.ts  Maestro JSON → A11yNode adapter       (pure)
src/capture.ts     orchestration: simctl + maestro mcp          (needs Mac; verified in S1)
src/mcp.ts         MCP server
src/cli.ts         CLI
src/agents-md.ts   `init --agents-md`: marked lookci section in CLAUDE.md or AGENTS.md (fs)
```
