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

**iOS limit today:** Maestro 2.13 does not report element types on iOS, so lookci can only tell text fields apart (by their hint). On iOS, `missing-label` and `small-target` run on text fields only; buttons, switches and the rest are covered once Maestro exposes their roles (Android support is planned for v2.1). `truncated` runs on every element.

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
