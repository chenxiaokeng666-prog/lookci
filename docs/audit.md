# `lookci audit` rules

`lookci audit [--run <id>] [--json]` checks the accessibility tree of every screen in a run (the latest by default) and exits 1 if any screen has a finding. The rules are deterministic: no model, no network. They live in `auditA11y` in [`src/a11y.ts`](../src/a11y.ts).

```
home  ok
settings
  missing-label  textfield  [id email]
  small-target  textfield "Code"  120×30 pt
  truncated  text "Your plan renews on the 3rd of every…"
```

For CI scripts, use `lookci audit --json`. It prints one JSON object with the `runId` and a `screens` array in screen-name order. Each screen has a `screen` name and a `findings` array (empty if it passes); each finding contains a `rule` and the affected `element`. The exit code is the same in either format.

"Interactive" below means an element with one of these roles: `button`, `link`, `switch`, `checkbox`, `textfield`, `slider`, `tab`, `menuitem`, `cell`.

**iOS limit today:** Maestro 2.13 does not report element types on iOS, so lookci can only tell text fields apart (by their hint). On iOS, `missing-label` and `small-target` run on text fields only; buttons, switches and the rest are covered once Maestro exposes their roles. Android has full roles (from the widget class), so these rules run on every element there; targets are 48 dp (32 dp at the screen edge). `truncated` runs on every element.

## `missing-label`

**Flags:** an interactive element with no accessibility label. A text field that has a value is exempt.

**Why it matters:** VoiceOver reads the label aloud. Without one, a field is announced as just "text field", and an icon-only button as just "button", and the user can't tell what it is for. See Apple HIG: [Accessibility › VoiceOver](https://developer.apple.com/design/human-interface-guidelines/accessibility#VoiceOver).

**Sample finding:** `missing-label  textfield  [id email]`

**Fix:** SwiftUI `.accessibilityLabel("Close")`, UIKit `accessibilityLabel`, React Native `accessibilityLabel`, Flutter `Semantics(label: ...)` or `IconButton(tooltip: ...)`.

`lookci review` marks this rule as an error; the other two are warnings.

## `small-target`

**Flags:** an interactive element narrower or shorter than 44 pt.

**Why it matters:** small targets are hard to hit, especially for people with limited dexterity, and lead to mis-taps on neighbouring controls. Apple recommends a hit target of at least 44×44 pt. See Apple HIG: [Accessibility › Buttons and controls](https://developer.apple.com/design/human-interface-guidelines/accessibility#Buttons-and-controls).

**Sample finding:** `small-target  textfield "Code"  120×30 pt`

**Fix:** enlarge the tappable frame, not the icon: SwiftUI `.frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())`, React Native `hitSlop` plus a larger `Pressable`, Flutter `BoxConstraints(minWidth: 44, minHeight: 44)`. lookci measures the accessibility frame, so a `hitSlop` that doesn't change it will still be reported.

## `truncated`

**Flags:** an element whose label ends in `…` or `...`.

**Why it matters:** clipped text hides information from everyone, and a truncated label is also what VoiceOver reads. Text that fits in English often truncates in longer languages or at large Dynamic Type sizes. See Apple HIG: [Typography](https://developer.apple.com/design/human-interface-guidelines/typography).

**Sample finding:** `truncated  text "Your plan renews on the 3rd of every…"`

**Fix:** let the text wrap, shorten the copy, or show the full text in a detail view.

**Limit:** this only sees truncation that reaches the accessibility label, such as text cut in code or a string that already ends in an ellipsis. A native label clipped on screen usually still exposes its full text, so it isn't flagged. The pixel diff catches that visually when it changes.

# `lookci review` region checks

`lookci review` runs the three rules above plus these, so the region swarm (D21) has findings to work from. All are deterministic and conservative: a miss beats a false alarm. Geometry rules look at leaf elements (no children) and run on the tree without masked elements. `style.allow` in `lookci.yml` drops a check by name. Severity `suggest` is taste: it is listed after `info` and is never a failure.

## `insets` (warn)

**Flags:** a text or control lying entirely inside the top 47 pt (status bar) or the bottom 34 pt (home indicator) of the screen.

**Why:** content in those bands is covered or hard to reach. Apple HIG: [Layout](https://developer.apple.com/design/human-interface-guidelines/layout).

**Threshold:** 47 pt top, 34 pt bottom, 1 pt tolerance; only on screens at least 800 pt tall (notch-class iPhones). Smaller screens have a 20 pt bar and no indicator, so the bands are unknown there.

**Limit:** `shortcut: fixed iOS bands, because the stripped status bar is not kept in the iOS tree; Android trees carry measured dp insets (status bar from the SystemUI window, 24 dp gesture bar), upgrade iOS when its tree carries insets (D21)`. Elements only partly in a band are not reported: a list scrolled under the bar looks the same.

## `clipped` (warn)

**Flags:** a leaf that extends more than 2 pt past its parent (when the parent has a label or is interactive) or past the screen's left or right edge.

**Why:** text wider than its button or screen is cut off. Apple's `textClipped` audit.

**Threshold:** 2 pt overhang (rounding). Fully offscreen leaves, vertical overhang at the screen edge and unlabelled containers are treated as scrolling.

## `overlap` (warn)

**Flags:** two sibling controls whose frames intersect.

**Why:** one tap lands on two things (Android Accessibility Test Framework: `DuplicateClickableBoundsCheck`).

**Threshold:** intersection above 2 pt on both axes and above 16 pt². Touching or 1 pt rounding overlaps and nested controls are ignored. On iOS only text fields have a role today, so it mostly fires on Android.

## `contrast` (warn)

**Flags:** a labelled leaf whose rendered text is too close to its background, sampled from the screenshot.

**Why:** low-contrast text is unreadable in sunlight and for low vision. WCAG AA; Apple HIG [Color and contrast](https://developer.apple.com/design/human-interface-guidelines/color#Contrast).

**Threshold:** below 4.5:1, or below 3:1 when the frame is at least 22 pt tall (about 18 pt type) or the element is interactive (its label may be an icon). The background is the frame's dominant colour (at least 60% of pixels); the foreground is the 90th-percentile pixel by distance from it, so anti-aliasing can only raise the ratio.

**Limit:** `shortcut: text over a photo or gradient (no dominant background colour) and frames with no visible glyph pixels are skipped, bold 14 pt text gets the 4.5 bar, upgrade by clustering in Lab and reading the font weight`. It stays a warning because every case it reports is a real measured ratio; the risk is misses, not false alarms.

## `emoji-icon` (suggest)

**Flags:** a label made only of emoji, such as a "🔥" button. `©`, digits and `★` do not count.

**Why:** emoji icons render differently per OS version and read as unfinished. Prefer a symbol (SF Symbols, Material icons) with an accessibility label.

## `placeholder-copy` (warn)

**Flags:** "Lorem ipsum", "John Doe" or "Jane Doe", `TODO` (upper case), a stub address like `name@email.com` or `@example.com`, "Untitled", a label that is exactly `undefined`, `null`, `NaN` or `[object Object]`, and `$0.00` on three or more elements.

**Why:** stub data that shipped. **Limit:** a Kanban column titled "TODO" or a notes app's "Untitled" is legitimate; allow it with `style.allow: [placeholder-copy]`.

## `vague-error` (suggest)

**Flags:** "Something went wrong", "An error occurred", or "Error" alone.

**Why:** an error that names no cause or next step. Say what failed and what the user can do.
