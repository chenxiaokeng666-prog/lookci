// A staged mobile screen, before and after fixes. It is drawn as HTML in DiffWorkbench and described here as a
// lookci a11y tree, so `site/scripts/staged-review.ts` can run the real review and diff code on it.
// Rects are % of the screen; the screen is an iPhone-class 393 x 854 pt, so 1% of the width is 3.93 pt and 1% of
// the height 8.54 pt. The after sits on a 4 pt grid with 24 pt side margins.
export const SCREEN = { w: 393, h: 854 };

export type El = {
  /** Same id in `before` and `after` = the same element; DiffWorkbench animates it from one to the other. */
  id: string;
  c: string; x: number; y: number; w: number; h: number; t?: string;
  /** In the a11y tree: [role, label]. Decoration (header art, avatar monogram, icons, clock) is not. */
  a?: [string, string];
  /** Children in the a11y tree. Their rects are still % of the screen, like every frame lookci reads. */
  kids?: El[];
  /** An element whose own finding is elsewhere lands with the fix to this element. */
  of?: string;
};

// A plan card: radio (decoration), name and price on the first row, billing line on the second. Cards are 72 pt tall.
const card = (id: string, y: number, label: string, price: string, body: Partial<El>, also: Partial<El> = {}, extra: El[] = []): El => ({
  id, c: id === "card" ? "m-card" : "m-card m-card-off", x: 6, y, w: 88, h: 8.43, a: ["button", label], ...also, kids: [
    { id: `${id}r`, c: id === "card" ? "m-radio m-radio-on" : "m-radio", x: 10.2, y: y + 2.93, w: 5.6, h: 2.58, ...also },
    { id: `${id}t`, c: "m-cardt", x: 18.8, y: y + 1.75, w: 33.2, h: 2.6, t: label, a: ["text", label], ...also },
    { id: `${id}p`, c: "m-cardp", x: 72, y: y + 1.75, w: 18, h: 2.6, t: price, a: ["text", price], ...also },
    { id: `${id}b`, c: "m-cardb", x: 18.8, y: y + 4.56, w: 45, h: 2.2, ...also, ...body, a: ["text", body.t!] },
    ...extra,
  ],
});

// Benefit rows: a drawn icon (decoration) and one line of text, 34 pt apart.
const ROW_Y = [42.4, 46.4, 50.35];
const benefits = (third: string, w = 78.7): El[] => ["Unlimited plans and routines", "Reminders that adapt to your day", third].flatMap((t, i) => [
  { id: `bi${i + 1}`, c: `m-bi m-bi${i + 1}`, x: 6, y: ROW_Y[i]!, w: 6.6, h: 3.04 },
  { id: `bt${i + 1}`, c: "m-bt", x: 15.3, y: ROW_Y[i]!, w: i === 2 ? w : 78.7, h: 3.04, t, a: ["text", t] },
]);

const OVERFLOW = "Every plan on every device, synced as you go. Billed yearly after your 7-day free trial ends, unless you cancel in Settings before it is over.";
const FINE = "No charge today. Cancel anytime in Settings.";
const name = (t: string): El => ({ id: "name", c: "m-name", x: 23.4, y: 32.55, w: 45, h: 2.4, t, a: ["text", t] });
const sub: El = { id: "sub", c: "m-sub", x: 23.4, y: 35, w: 45, h: 2.1, t: "Pro member since 2023", a: ["text", "Pro member since 2023"] };
// Small print under the button: three links with 44 pt targets, and the dots between them (decoration).
const link = (id: string, t: string, x: number, w: number): El => ({ id, c: "m-link", x, y: 89.54, w, h: 5.2, t, a: ["link", t], of: "cta" });
const dot = (id: string, x: number): El => ({ id, c: "m-link m-dot", x, y: 89.54, w: 1.6, h: 5.2, t: "·", of: "cta" });

// Modifier classes that only `before` has (m-grad, m-av0, m-ghost, m-low) are the sloppy styling; they switch off
// when that element's fix lands.
export const before: El[] = [
  { id: "hero", c: "m-hero m-grad", x: 0, y: 0, w: 100, h: 38 },
  { id: "time", c: "m-time", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { id: "title", c: "m-title m-one", x: 6, y: 19, w: 83, h: 4.4, t: "Choose the plan th…", a: ["text", "Choose the plan th…"] },
  { id: "av", c: "m-av m-av0", x: 9.2, y: 32.2, w: 11.2, h: 5.15, t: "👤", a: ["image", "👤"] },
  name("John Doe"), sub,
  ...benefits("Sync on iPhone, iPad, Mac, Apple Watch and the web", 104),
  { id: "skip", c: "m-skip m-ghost", x: 66, y: 61.2, w: 20, h: 5.2, t: "Skip", a: ["button", "Skip"] },
  card("card", 55.74, "Premium annual", "$59.99", { c: "m-cardb m-wrap", w: 71.2, h: 6.6, t: OVERFLOW }),
  card("card2", 75, "Monthly", "$7.99", { t: "Billed every month" }),
  { id: "fine", c: "m-fine m-low", x: 6, y: 85, w: 88, h: 2.4, t: FINE, a: ["text", FINE] },
  { id: "cta", c: "m-cta", x: 6, y: 96, w: 88, h: 4, t: "Start free trial", a: ["button", "Start free trial"] },
  { id: "home", c: "m-home", x: 36, y: 98.3, w: 28, h: 0.5 },
];

export const after: El[] = [
  { id: "hero", c: "m-hero", x: 0, y: 0, w: 100, h: 38 },
  { id: "time", c: "m-time", x: 7, y: 1.6, w: 20, h: 2.4, t: "9:41" },
  { id: "skip", c: "m-skip", x: 74, y: 5.8, w: 20, h: 5.2, t: "Skip", a: ["button", "Skip"] },
  { id: "title", c: "m-title", x: 6, y: 12.2, w: 83, h: 8.6, t: "Choose the plan that fits your day", a: ["text", "Choose the plan that fits your day"] },
  // The member card lands with the placeholder fix, floating where the header's white foreground hill meets the page.
  { id: "mcard", c: "m-mcard", x: 6, y: 30.7, w: 88, h: 8.2, of: "name" },
  { id: "av", c: "m-av", x: 9.2, y: 32.2, w: 11.2, h: 5.15, t: "AR" },
  name("Alex Rivera"), sub,
  ...benefits("Sync on iPhone, iPad and Mac"),
  // The savings badge ($59.99 against 12 × $7.99 = $95.88) and the per-month price land with the card text's fix.
  card("card", 55.74, "Premium annual", "$59.99", { t: "7 days free, then yearly" }, {}, [
    { id: "badge", c: "m-badge", x: 54.5, y: 57.61, w: 17.6, h: 2.34, t: "Save 37%", a: ["text", "Save 37%"], of: "cardb" },
    { id: "permo", c: "m-cardp m-permo", x: 72, y: 60.3, w: 18, h: 2.2, t: "$5.00/mo", a: ["text", "$5.00/mo"], of: "cardb" },
  ]),
  // Monthly closes the gap Skip left, with Skip's fix.
  card("card2", 65.34, "Monthly", "$7.99", { t: "Billed every month" }, { of: "skip" }),
  { id: "fine", c: "m-fine", x: 6, y: 78.94, w: 88, h: 2.4, t: FINE, a: ["text", FINE] },
  { id: "cta", c: "m-cta", x: 6, y: 82.67, w: 88, h: 6.56, t: "Start free trial", a: ["button", "Start free trial"] },
  link("restore", "Restore purchases", 18.2, 31.55), dot("dot1", 49.75), link("terms", "Terms", 51.4, 13.23),
  dot("dot2", 64.63), link("privacy", "Privacy", 67.1, 14.76),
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
