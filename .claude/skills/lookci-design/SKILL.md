---
name: lookci-design
description: lookci's visual language for every UI it ships. Use before changing the site (`site/`), the review viewer (`src/viewer.ts`), the annotated findings page, or any docs screenshot.
---

lookci reviews frontends, so its own UI is the proof of taste. One language, two surfaces: the site and the generated viewer must look like the same product.

## Source of truth

- **Tokens**: `site/src/styles/global.css` (`:root` and its dark block). The viewer's inline CSS in `src/viewer.ts` mirrors those values under shorter names; when one changes, change both.
- **Logo**: the two-pane mark in `site/src/components/Header.astro`, reused inline in the viewer header.
- **Reference look**: https://ychetra.github.io/lookci/

## Rules

1. **Monochrome chrome, colour is data.** Ink, greys and hairlines carry the interface. Colour appears only with a diff meaning: green ok/added, red diff/removed, amber audit/caution, blue moved/highlight, purple determinism mask. A coloured element with no diff meaning is a bug.
2. **One solid button per surface.** The ink button marks the single primary action (Copy command, Close). Everything else is an outline or a quiet segmented/tool button.
3. **Type is Inter in sentence case** with tight tracking on headings; JetBrains Mono only for things a person types or reads as code (commands, run ids, element text in changes). Labels stay sentence case and plain.
4. **Structure encodes something.** A border, pill, count or divider earns its place by carrying information the reader would otherwise miss; a count shown twice is removed once.
5. **Screens sit on a well.** Captures render on the dotted `--well` stage with a hairline ring and `--shadow-stage`; the image is the hero, chrome recedes around it.
6. **Words name what happens.** Buttons say the action ("Copy command"), notes say what the thing is ("Hatched: determinism masks, ignored by the diff"). Errors state cause and fix.
7. **Motion answers input only**: press scale, hover tint, 160ms with `--ease-out`, and nothing under `prefers-reduced-motion`.
8. **Quality floor**: light and dark from the system, visible `--ring` focus, works at 390px with no horizontal scroll, the viewer stays one self-contained file (no web fonts, no CDN) that works offline and served (`review --serve`, D27).

## Check before done

Screenshot the changed surface in light and dark, at 1440 and 390 wide, beside the live site. Every rule above holds on each shot. Docs images (`docs/assets/review-viewer.png`, `site/public/screens/review-viewer.png`) are regenerated at 1200x750 light when the viewer's look changes.
