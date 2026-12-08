# 09 — Spike S2: Android capture parity (D21)

> Same questions as S1 ([`04`](04-spike-s1-a11y-capture.md)), answered on an Android emulator. Run 2026-12-08 on the owner's Mac, headless. Resolves the "font/animation commands unverified" note in [`07`](07-plan-modes-swarm-android.md) §5.

## Setup

| | |
|---|---|
| AVD | `Journaly_Dev`: Pixel-class, 1080×2400, 420 dpi, **API 36** `google_apis` `arm64-v8a`, Android 16 |
| Tools | emulator 37.2.13, adb (SDK platform-tools), Maestro **2.13.0**, JDK 17 (`JAVA_HOME` needed, as on iOS) |
| App | Journaly release APK (React Native), QA account |
| Boot | `emulator -avd Journaly_Dev -no-window -no-audio -no-boot-anim -timezone Europe/Paris` in the background: **no window ever opened**; `sys.boot_completed` after **53 s** (cold) |

## Verify during the spike (commands run through `adb -s emulator-5554 …`)

| Rule | Command | Works? | Notes |
|---|---|---|---|
| Install | `adb install -r app-release.apk` | ✅ | 27 s for a release APK. Package id read with `aapt dump badging` (`package: name=…`) before install; `pm list packages` shows it after |
| Status bar | `shell settings put global sysui_demo_allowed 1`, then `shell am broadcast -a com.android.systemui.demo -e command enter`, `… command clock -e hhmm 0941`, `… battery -e level 100 -e plugged false`, `… network -e wifi show -e level 4 -e fully true`, `… network -e mobile show -e datatype none -e level 4 -e fully true`, `… notifications -e visible false` | ✅ | Every broadcast returns `result=0`; the screenshot shows `9:41`. **Gotcha:** `cmd uimode night …` made the clock jump back to the real time (`2:06`): demo mode is dropped. Order is therefore appearance first, demo mode last. The mobile icon was not stable across my manual spike (`3G` with bars) and lookci's own runs (no mobile icon); it was identical across lookci runs, which is what the baseline needs. The spec keeps the commands as run |
| Status bar in the tree | `maestro mcp` `inspect_screen` | ⚠️ | Unlike iOS, the tree clock reads `9:41 PM` once demo mode is on, but SystemUI windows (clock, wifi, battery, mobile) still appear as a top-level window and change with signal state, so lookci strips them as on iOS |
| Locale (per app) | `shell cmd locale set-app-locales <pkg> --locales fr-FR` | ✅ | Verified on Settings: UI switched to French after `am force-stop` + relaunch. Applies on next launch, like iOS |
| Locale (system) | `shell settings put system system_locales fr-FR` | ❌ | Accepted (`rc=0`) but `am get-config` stays `en-rUS`. `setprop persist.sys.locale` needs root. Not used; the AVD's locale (`en-US`) is the baseline and goes into config |
| Timezone, at boot | `emulator … -timezone Europe/Paris` | ✅ | `date` printed `CET`, `persist.sys.timezone` = `Europe/Paris` (host is `+07`) |
| Timezone, running emulator | `shell cmd alarm set-timezone America/New_York` | ✅ | No root; `date` flipped to `EST` and back. `shell setprop persist.sys.timezone …` ❌ without root ("Failed to set property"); works after `adb root`, but not needed |
| Dark mode | `shell cmd uimode night yes` / `no` | ✅ | `cmd uimode night` reads back `yes`; `am get-config` shows `-night-`; the app rendered dark |
| Animation scales | `shell settings put global window_animation_scale 0` (also `transition_animation_scale`, `animator_duration_scale`) | ✅ | `settings get` reads `0` for all three |
| Font scale | `shell settings put system font_scale 1.3` | ✅ | Text visibly larger in the app (header and body); `1.0` restores |
| Screenshot | `adb exec-out screencap -p > f.png` | ✅ | 1080×2400 RGBA PNG. **2.5 s** first call, **0.8–0.9 s** warm. Two warm frames of an idle screen differed byte-wise (PNG encoding or a blinking element), which is what the settle loop's pixel comparison is for. lookci uses `shell screencap -p <file>` + `adb pull` because `Exec` returns text |
| Hierarchy | `maestro mcp` `inspect_screen` with `device_id: emulator-5554` | ✅ | See below |
| Density | `shell wm density` → `Physical density: 420` | ✅ | `Override density:` line appears when changed; lookci prefers it |
| Props | `shell getprop` → `ro.build.version.sdk`, `ro.build.fingerprint`, `ro.product.cpu.abi` | ✅ | Fingerprint fields |
| Insets | `dumpsys window` `InsetsSource` | ✅ | statusBars `[0,0][1080,132]` = 132 px = 50.3 dp (this AVD has a cutout); navigationBars `[0,2337][1080,2400]` = 63 px = **24 dp** (gesture navigation, `navigation_mode` 2) |

## Maestro hierarchy on Android

- Same server and tools as iOS: `ui_schema.platform` is `android`; abbreviations `b` bounds, `txt`, `rid` resource-id, `a11y` content-desc, `hint`, `cls` class, `val`, `scroll`; defaults omitted (`clickable:false`, `enabled:true`, `selected:false`).
- **Bounds are px** (`[x1,y1][x2,y2]`), so `dp = px × 160 ÷ density`. 1080 px at 420 dpi = 411.43 dp.
- **The root has no bounds** (`{"enabled":false,"c":[window…]}`): one child per window. The app window comes first or last, so lookci picks windows by content, not position. Status bar window: `com.android.systemui:id/status_bar_launch_animation_container` … `clock`, `wifi_signal`, `mobile_combo`, `battery`. No navigation bar window: the gesture handle is not in the tree.
- **Roles are real.** 194 nodes on the Journaly chat screen: `android.widget.Button` (19, all `clickable`), `EditText` (1, with `hint`), `TextView` (21), `ImageView` (10), `FrameLayout`/`ViewGroup`/`View` containers, and clickable `FrameLayout`/`View` for bottom-nav items and tabs, `SeekBar` for a chart. React Native SVG nodes show as `com.horcrux.svg.*` and obfuscated class names (`tm7`), which map to no role. `content-desc` is the label; the visible `text` repeats it on a child `TextView`.
- The `inspect_screen` text starts with a line `Important: Maestro Viewer is available at http://127.0.0.1:9999/…` before the JSON. lookci's JSON scanner already skips it.
- A full-screen scrim is a clickable `Button` with `content-desc` (`Ask me later`) covering the dialog; fine for the diff, noisy for `overlap`.
- Real fixtures: `test/fixtures/maestro-inspect-android-chat-modal.json` (status bar last) and `…-performance.json` (status bar first). Account name, timezone text and package id are replaced.

## Timings (warm unless noted)

| Step | Time |
|---|---|
| `maestro mcp` start | 6.3–7.1 s |
| First `inspect_screen` (driver install and start on the emulator) | 10.5–12.6 s, once per session |
| `inspect_screen` | **0.97–1.3 s** (18 KB), vs 121–147 ms on iOS |
| `run` of one `tapOn` segment | 5.1–6.2 s, vs ~1 s per iOS segment |
| `screencap` | 0.8–0.9 s (2.5 s cold) |
| `lookci capture`, 4 screens | **59–91 s** including a 27 s APK install and one-time driver start (`maestro` 7 s + 11 s) |

Android is slower per screen than iOS (hierarchy ×8, segment ×5) but the D15 shape holds: one JVM and one driver stay warm across segments.

## Findings that changed the code

1. **Demo mode is lost when appearance changes.** Determinism order: `uimode` first, demo mode last (`src/android.ts`).
2. **`System UI isn't responding` dialog on first launch** when the freshly booted headless emulator was still loaded (load average 33, 2 minutes after boot); it covered the app. lookci waits for `sys.boot_completed` but not for quiet; flows should tolerate this (`extendedWaitUntil`) and a warm emulator avoids it.
3. **An unsynchronised flow is a real diff, not a false one.** The first baseline of Journaly's Performance tab was a blank screen: the app loads data after the tab switch, two blank frames matched, so settle called it stable. The next runs captured the loaded screen and `diff` correctly reported `CHANGED 13% (38 semantic)`. The same applies on iOS. Fix in the flow: `extendedWaitUntil: visible: <text>` before each `takeScreenshot`.
4. **Live content needs a mask.** Journaly's Journal tab prints the current date (`Tuesday, December 8`). It is stable within a day; tomorrow it would diff. Mask it with a `testID` (`determinism.masks`).
5. **System locale cannot be set without root**; only per-app locales are pinned. Documented as a limit.
6. **One `flows` path serves one app id.** A Maestro flow names its `appId` (`com.example.app` on Android, a bundle id on iOS), so a project with both platforms needs separate flow folders and config files today. Not solved here.
7. **The emulator is left running** after a capture, like a booted simulator. This spike shut it down with `adb emu kill` (verified: no `qemu-system` process, empty `adb devices`) after resetting demo mode, animation scales, font scale, night mode and timezone.

## End-to-end result

`lookci capture` (CLI, `--platform` omitted: `app.android` is the only platform) on Journaly's release APK, 4 screens (`chat`, `performance`, `journal`, `spend`) through one Maestro flow with `extendedWaitUntil` before each `takeScreenshot`.

| Step | Result |
|---|---|
| First attempt (flow without waits) | Baseline of `performance` was a blank tab (data not loaded yet; settle saw two identical blank frames). Run 3 then showed `CHANGED 13.02% (38 semantic)`: a correct report of a real difference, fixed in the flow |
| Baseline, flow with waits | 4 screens, accepted |
| Run 1 vs baseline | **4 unchanged**, 0 changed pixels, 0 semantic diffs, exit 0 (capture 78 s) |
| Run 2 vs baseline | **4 unchanged**, exit 0 (capture 105 s) |
| Runs 3–5 | **Aborted, not diffs:** `extendedWaitUntil` timed out after 15 s on blank `chat` / `journal` screens. The emulator's network was dropping packets (`ping 8.8.8.8`: 50% loss) so the app never loaded its data. No run was stored as finished, so `diff` refused to compare (exit 2), as designed |
| `lookci review` / `audit` on run 2 | 38 findings, all plausible: Journaly's 36–44 dp controls (header buttons 44 dp, chat chips 38 dp, composer 36 dp) are under 48 dp, and two amounts on `journal` have 3.0:1 contrast. Found and fixed an Android bug here: the stored-tree schema in `review.ts` dropped `platform`/`insets`, so the unit read `pt, under 44` |

So: **0 false diffs across 2 runs on 4 screens** (the bar the owner set), but only 2 of the 5 attempts that day got far enough to compare, because the app depends on a network the emulator could not reach reliably. The 50-run D9 gate has not been attempted on Android.

## Pass bars

| Bar | Requirement | Result |
|---|---|---|
| Correctness | PNG and tree of the same frame | ✅ screenshot and `inspect_screen` per screen, tree scaled to the PNG by `maskRects` |
| Speed | warm session | ⚠️ ~1 s hierarchy, 5 s segment; a 4-screen run is 59–84 s warm |
| Stability | 0 false diffs over 2 runs | ✅ 0 false diffs over 2 compared runs (4 screens each); 3 further attempts aborted on app load, see above |
| D9 gate | < 2% false diffs over 50 runs | **Not run.** 2 runs only |

## Output

- Decision D21 stands. No new decision row.
- `src/android.ts`, Android branches in `src/config.ts`, `src/fingerprint.ts`, `src/capture.ts`, `src/maestro-hierarchy.ts`, `src/a11y.ts`; 28 new tests; two real fixtures.
- Shortcuts left: `grep -rn "shortcut:" src/`.
