import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { textContrast } from "../src/contrast.ts";
import { png } from "./helpers.ts";

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
/** A 100×60 px screen with a 20×6 px "glyph" block inside a 40×20 px label frame at (10,10). */
const label = (bg: Rgb, fg: Rgb) => PNG.sync.read(png(100, 60, bg, [{ x: 15, y: 16, w: 20, h: 6, rgb: fg }]));
const frame = { x: 10, y: 10, width: 40, height: 20 };

test("textContrast: WCAG ratio of the dominant foreground against the dominant background", () => {
  assert.equal(Math.round(textContrast(label(WHITE, [0, 0, 0]), frame)!), 21);
  const grey = textContrast(label(WHITE, [170, 170, 170]), frame)!;
  assert.ok(grey > 2.2 && grey < 2.4, `#aaa on white is 2.3:1, got ${grey}`);
  const dark = textContrast(label([18, 18, 18], [90, 90, 90]), frame)!;
  assert.ok(dark > 2 && dark < 3, `dark mode works the same way, got ${dark}`);
});

test("textContrast: no answer when the pixels cannot tell (no glyph, busy background, empty or offscreen frame)", () => {
  assert.equal(textContrast(label(WHITE, WHITE), frame), undefined, "nothing but background");
  const busy = PNG.sync.read(png(100, 60, WHITE, [{ x: 10, y: 10, w: 20, h: 20, rgb: [0, 0, 0] }]));
  assert.equal(textContrast(busy, frame), undefined, "half the frame is not one background colour");
  assert.equal(textContrast(label(WHITE, [0, 0, 0]), { x: 10, y: 10, width: 0, height: 20 }), undefined);
  assert.equal(textContrast(label(WHITE, [0, 0, 0]), { x: 500, y: 10, width: 40, height: 20 }), undefined);
});
