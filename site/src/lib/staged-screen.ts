// A staged mobile screen, before and after fixes. It is drawn as HTML in DiffWorkbench and described here as a
// lookci a11y tree, so `site/scripts/staged-review.ts` can run the real review and diff code on it.
// Rects are % of the screen; the screen is an iPhone-class 393 x 854 pt.
export const SCREEN = { w: 393, h: 854 };

export type El = {
  /** Same id in `before` and `after` = the same element; DiffWorkbench animates it from one to the other. */
  id: string;
  c: string; x: number; y: number; w: number; h: number; t?: string;
  /** In the a11y tree: [role, label]. Decoration (gradient, avatar, home indicator, clock) is not. */
  a?: [string, string];
  /** Children in the a11y tree. Their rects are still % of the screen, like every frame lookci reads. */
  kids?: El[];
  /** An element that only exists in `after` lands with the fix to this element. */
  of?: string;
};

// Topic chips. Before: padded wide, so the row runs off the screen. After: tighter, inside a horizontal scroller
// whose next chip peeks at the edge.
const CHIP_Y = 43.4;
const chip = (id: string, t: string, x: number, w: number, extra: Partial<El> = {}): El =>
  ({ id, c: id === "c1" ? "m-chip m-chip-on" : "m-chip", x, y: CHIP_Y, w, h: 5.2, t, a: ["button", t], ...extra });
const wideChips = [chip("c1", "Focus", 6, 22), chip("c2", "Habits", 30.5, 24), chip("c3", "Sleep", 57, 21), chip("c4", "Reading", 80.5, 27)];
const fitChips = [
  chip("c1", "Focus", 6, 18, { of: "c4" }), chip("c2", "Habits", 26, 20, { of: "c4" }), chip("c3", "Sleep", 48, 17, { of: "c4" }),
  chip("c4", "Reading", 67, 23), chip("c5", "Fitness", 92, 21, { of: "c4" }),
];

const OVERFLOW = "Every plan on every device, synced as you go. Billed yearly after your 7-day free trial ends, unless you cancel in Settings before it is over.";
const cardTitle: El = { id: "cardt", c: "m-cardt", x: 10, y: 53.6, w: 56, h: 3, t: "Premium annual", a: ["text", "Premium annual"] };
const cardPrice: El = { id: "cardp", c: "m-cardp", x: 66, y: 53.6, w: 24, h: 3, t: "$59.99", a: ["text", "$59.99"] };
const monthly: El = {
  id: "card2", c: "m-card m-card-off", x: 6, y: 67, w: 88, h: 8.2, a: ["button", "Monthly"], kids: [
    { id: "card2t", c: "m-cardt", x: 10, y: 68.6, w: 56, h: 3, t: "Monthly", a: ["text", "Monthly"] },
    { id: "card2p", c: "m-cardp", x: 66, y: 68.6, w: 24, h: 3, t: "$7.99", a: ["text", "$7.99"] },
    { id: "card2b", c: "m-cardb", x: 10, y: 72, w: 80, h: 2.2, t: "Billed every month", a: ["text", "Billed every month"] },
  ],
};

// Modifier classes that only `before` has (m-grad, m-onhero, m-low, m-ghost) are the sloppy styling; they
// switch off when that element's fix lands.
export const before: El[] = [
  { id: "hero", c: "m-hero m-grad", x: 0, y: 0, w: 100, h: 30 },
  { id: "time", c: "m-time m-onhero", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { id: "title", c: "m-title m-onhero m-one", x: 6, y: 19.4, w: 83, h: 4.4, t: "Choose the plan th…", a: ["text", "Choose the plan th…"] },
  { id: "av", c: "m-av", x: 6, y: 34, w: 11, h: 5 },
  { id: "name", c: "m-name", x: 21, y: 33.6, w: 60, h: 3, t: "John Doe", a: ["text", "John Doe"] },
  { id: "sub", c: "m-sub", x: 21, y: 37.2, w: 73, h: 3, t: "Lorem ipsum dolor sit amet", a: ["text", "Lorem ipsum dolor sit amet"] },
  ...wideChips,
  { id: "skip", c: "m-skip m-ghost", x: 68, y: 59.4, w: 20, h: 5.2, t: "Skip", a: ["button", "Skip"] },
  {
    id: "card", c: "m-card", x: 6, y: 52, w: 88, h: 10, a: ["button", "Premium annual"], kids: [
      cardTitle, cardPrice,
      { id: "cardb", c: "m-cardb", x: 10, y: 57.2, w: 80, h: 6.4, t: OVERFLOW, a: ["text", OVERFLOW] },
    ],
  },
  monthly,
  { id: "fine", c: "m-fine m-low", x: 6, y: 81.6, w: 88, h: 2.4, t: "Cancel anytime. No hidden fees.", a: ["text", "Cancel anytime. No hidden fees."] },
  { id: "cta", c: "m-cta", x: 6, y: 96, w: 88, h: 4, t: "Start free trial", a: ["button", "Start free trial"] },
  { id: "home", c: "m-home", x: 36, y: 98.3, w: 28, h: 0.5 },
];

export const after: El[] = [
  { id: "hero", c: "m-hero", x: 0, y: 0, w: 100, h: 30 },
  { id: "time", c: "m-time", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { id: "skip", c: "m-skip", x: 74, y: 5.8, w: 20, h: 5.2, t: "Skip", a: ["button", "Skip"] },
  { id: "title", c: "m-title", x: 6, y: 16.2, w: 83, h: 8.6, t: "Choose the plan that fits your day", a: ["text", "Choose the plan that fits your day"] },
  { id: "av", c: "m-av", x: 6, y: 34, w: 11, h: 5 },
  { id: "name", c: "m-name", x: 21, y: 33.6, w: 60, h: 3, t: "Alex Rivera", a: ["text", "Alex Rivera"] },
  { id: "sub", c: "m-sub", x: 21, y: 37.2, w: 73, h: 3, t: "Synced across your devices", a: ["text", "Synced across your devices"] },
  // A horizontal scroller: an unlabelled container, which lookci reads as scrolling, not clipping.
  { id: "scroll", c: "m-scroll", x: 0, y: CHIP_Y, w: 100, h: 5.2, a: ["other", ""], of: "c4", kids: fitChips },
  {
    id: "card", c: "m-card", x: 6, y: 52, w: 88, h: 10, a: ["button", "Premium annual"], kids: [
      cardTitle, cardPrice,
      { id: "cardb", c: "m-cardb", x: 10, y: 57.2, w: 80, h: 4.2, t: "Billed yearly after a 7-day free trial. Cancel in Settings.", a: ["text", "Billed yearly after a 7-day free trial. Cancel in Settings."] },
    ],
  },
  monthly,
  { id: "fine", c: "m-fine", x: 6, y: 81.6, w: 88, h: 2.4, t: "Cancel anytime. No hidden fees.", a: ["text", "Cancel anytime. No hidden fees."] },
  { id: "cta", c: "m-cta", x: 6, y: 86.6, w: 88, h: 6.6, t: "Start free trial", a: ["button", "Start free trial"] },
  { id: "home", c: "m-home", x: 36, y: 98.3, w: 28, h: 0.5 },
];

/** Every element, children included, in drawing order. */
export const flat = (els: El[]): El[] => els.flatMap((e) => [e, ...flat(e.kids ?? [])]);

type Node = { role: string; label?: string; frame: { x: number; y: number; width: number; height: number }; children?: Node[] };
const pt = (n: number, of: number) => Math.round(((n * of) / 100) * 100) / 100;

const nodeOf = (e: El): Node => {
  const kids = (e.kids ?? []).filter((k) => k.a);
  return {
    role: e.a![0],
    ...(e.a![1] && { label: e.a![1] }),
    frame: { x: pt(e.x, SCREEN.w), y: pt(e.y, SCREEN.h), width: pt(e.w, SCREEN.w), height: pt(e.h, SCREEN.h) },
    ...(kids.length && { children: kids.map(nodeOf) }),
  };
};

/** The screen as lookci reads it: a root frame in points with the labelled elements (and their children) under it. */
export function treeOf(els: El[]): Node {
  return { role: "other", frame: { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h }, children: els.filter((e) => e.a).map(nodeOf) };
}
