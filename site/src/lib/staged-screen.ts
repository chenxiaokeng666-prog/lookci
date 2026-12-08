// A staged mobile screen, before and after fixes. It is drawn as HTML in DiffWorkbench and described here as a
// lookci a11y tree, so `site/scripts/staged-review.ts` can run the real review and diff code on it.
// Rects are % of the screen; the screen is an iPhone-class 393 x 854 pt.
export const SCREEN = { w: 393, h: 854 };

export type El = {
  c: string; x: number; y: number; w: number; h: number; t?: string; svg?: string;
  /** In the a11y tree: [role, label]. Decoration (gradient, avatar, line, home indicator, clock) is not. */
  a?: [string, string];
};

const bell = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

export const before: El[] = [
  { c: "m-hero", x: 0, y: 0, w: 100, h: 33 },
  { c: "m-time m-white", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { c: "m-emoji", x: 81.5, y: 5.2, w: 12, h: 5.6, t: "🚀", a: ["button", "🚀"] },
  { c: "m-title m-white", x: 6, y: 16, w: 80, h: 12, t: "Supercharge your day", a: ["text", "Supercharge your day"] },
  { c: "m-av", x: 6, y: 36.5, w: 11, h: 5 },
  { c: "m-name", x: 21, y: 36, w: 50, h: 3, t: "John Doe", a: ["text", "John Doe"] },
  { c: "m-sub", x: 21, y: 40, w: 74, h: 3, t: "Lorem ipsum dolor sit amet", a: ["text", "Lorem ipsum dolor sit amet"] },
  { c: "m-fine m-low", x: 6, y: 49.8, w: 80, h: 2.4, t: "Cancel anytime. No hidden fees.", a: ["text", "Cancel anytime. No hidden fees."] },
  { c: "m-rowt", x: 6, y: 56.2, w: 62, h: 3.4, t: "Premium annual subscri…", a: ["text", "Premium annual subscri…"] },
  { c: "m-info", x: 84, y: 55.7, w: 8.1, h: 3.7, t: "i", a: ["button", "Info"] },
  { c: "m-line", x: 6, y: 62, w: 88, h: 0.2 },
  { c: "m-btn m-primary", x: 6, y: 68, w: 52, h: 7, t: "Start free trial", a: ["button", "Start free trial"] },
  { c: "m-btn m-ghost", x: 46, y: 69.5, w: 34, h: 6, t: "Skip", a: ["button", "Skip"] },
  { c: "m-btn m-primary", x: 6, y: 96, w: 88, h: 4, t: "Continue", a: ["button", "Continue"] },
  { c: "m-home", x: 36, y: 98.3, w: 28, h: 0.5 },
];
export const after: El[] = [
  { c: "m-hero m-flat", x: 0, y: 0, w: 100, h: 30 },
  { c: "m-time", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { c: "m-iconbtn", x: 81, y: 5.2, w: 11.5, h: 5.3, svg: bell, a: ["button", "Notifications"] },
  { c: "m-title", x: 6, y: 16, w: 80, h: 12, t: "Choose your plan", a: ["text", "Choose your plan"] },
  { c: "m-av", x: 6, y: 36.5, w: 11, h: 5 },
  { c: "m-name", x: 21, y: 36, w: 50, h: 3, t: "Alex Rivera", a: ["text", "Alex Rivera"] },
  { c: "m-sub", x: 21, y: 40, w: 74, h: 3, t: "Synced across your devices", a: ["text", "Synced across your devices"] },
  { c: "m-fine", x: 6, y: 49.8, w: 80, h: 2.4, t: "Cancel anytime. No hidden fees.", a: ["text", "Cancel anytime. No hidden fees."] },
  { c: "m-rowt", x: 6, y: 56.2, w: 62, h: 3.4, t: "Premium annual", a: ["text", "Premium annual"] },
  { c: "m-info m-ok", x: 80.5, y: 54.9, w: 11.5, h: 5.3, t: "i", a: ["button", "Info"] },
  { c: "m-line", x: 6, y: 62, w: 88, h: 0.2 },
  { c: "m-btn m-primary", x: 6, y: 68, w: 52, h: 7, t: "Start free trial", a: ["button", "Start free trial"] },
  { c: "m-btn m-ghost", x: 62, y: 68, w: 32, h: 7, t: "Skip", a: ["button", "Skip"] },
  { c: "m-btn m-primary", x: 6, y: 85.5, w: 88, h: 7, t: "Continue", a: ["button", "Continue"] },
  { c: "m-home", x: 36, y: 98.3, w: 28, h: 0.5 },
];

type Node = { role: string; label?: string; frame: { x: number; y: number; width: number; height: number }; children?: Node[] };
const pt = (n: number, of: number) => Math.round(((n * of) / 100) * 100) / 100;

/** The screen as lookci reads it: a root frame in points with the labelled elements as children. */
export function treeOf(els: El[]): Node {
  const children: Node[] = els.filter((e) => e.a).map((e) => ({
    role: e.a![0],
    label: e.a![1],
    frame: { x: pt(e.x, SCREEN.w), y: pt(e.y, SCREEN.h), width: pt(e.w, SCREEN.w), height: pt(e.h, SCREEN.h) },
  }));
  return { role: "other", frame: { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h }, children };
}
