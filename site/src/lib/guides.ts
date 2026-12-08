// Answer pages: first paragraph answers the question, under 600 words, one copyable prompt each.
import { INSTALL, SETUP_PROMPT } from "./setup";

export type Guide = {
  slug: string;
  title: string;
  description: string;
  /** First paragraph: the direct answer. */
  answer: string;
  sections: { h: string; p?: string; list?: string[] }[];
  promptTitle: string;
  prompt: string;
};

export const guides: Guide[] = [
  {
    slug: "agent-checks-its-own-ui",
    title: "How does an AI agent check its own UI changes?",
    description: "An agent needs real screenshots, a baseline to compare with, and checks that do not depend on its own opinion. lookci gives it all three over MCP.",
    answer:
      "An AI coding agent checks its own UI change by running the app, capturing the real screens, and comparing them with an accepted baseline, using deterministic checks instead of its own impression of the code. With lookci the agent calls capture, diff and review over MCP, reads the findings (a changed button label, a 36 pt tap target, text that appears twice), fixes the code and captures again. A human, not the agent, accepts the new baseline.",
    sections: [
      {
        h: "Why reading the diff is not enough",
        p: "A model that only reads its own code cannot see a clipped label, a shifted grid or a missing accessibility label. It needs the rendered screen. It also needs something to compare with, or every change looks intentional.",
      },
      {
        h: "The loop",
        list: [
          "capture runs your existing Maestro flows on a pinned iOS simulator (9:41 status bar, fixed locale, motion off) and stores a PNG and the accessibility tree per screen.",
          "diff compares each screen with its baseline, pixel and accessibility tree, and prints lines like ~ button \"Save\" → \"Submit\".",
          "review runs 11 deterministic checks (a11y, copy, layout, pixel, insets, clipped, overlap, contrast, emoji-icon, placeholder-copy, vague-error) and prints one line per finding with its rect in points.",
          "screen with kind annotated or compare returns an image with numbered circles, so the human can check what the agent found.",
        ],
      },
      {
        h: "Why the agent cannot approve itself",
        p: "lookci exposes no approve tool. Only the CLI command lookci accept writes baselines, and the skill tells agents never to run it. An agent that could approve its own baselines would accept its own bugs.",
      },
      {
        h: "What it does not do",
        p: "lookci never builds your app and runs on macOS with an Xcode simulator today. Android is next. It captures what your Maestro flows already screenshot.",
      },
    ],
    promptTitle: "Prompt: give this agent eyes on its UI",
    prompt: SETUP_PROMPT,
  },
  {
    slug: "catch-ai-slop-ui",
    title: "Catch AI-slop UI in SwiftUI, React Native and Flutter",
    description: "Placeholder copy, doubled text, clipped labels and emoji icons ship when nobody looks at the screen. lookci checks the rendered screen of any iOS stack.",
    answer:
      "Catch AI-slop UI by reviewing the rendered screen, not the source: placeholder text, doubled copy, clipped labels, low contrast, emoji used as icons and tap targets under 44 pt are visible in the accessibility tree and the screenshot, whichever framework drew them. lookci runs these checks deterministically on a real simulator screen of your SwiftUI, React Native, Expo or Flutter app, and flags taste-level findings as suggestions that never block.",
    sections: [
      {
        h: "What slop looks like on a screen",
        list: [
          "Lorem ipsum, John Doe, TODO, name@email.com or $0.00 left in place (placeholder-copy).",
          "The same text stacked twice after a bad merge (copy).",
          "A label wider than its button or the screen (clipped), or content under the status bar (insets).",
          "Grey text on a grey card (contrast, 4.5:1, or 3:1 for large text).",
          "A flame emoji as the only button label (emoji-icon) and “Something went wrong” as the only error (vague-error).",
        ],
      },
      {
        h: "Why it works across frameworks",
        p: "lookci never reads your source. It drives the built app with Maestro, so SwiftUI, UIKit, React Native, Expo and Flutter produce the same artefacts: a PNG and an accessibility tree. Fixes you hand your agent differ per framework: .accessibilityLabel in SwiftUI, accessibilityLabel and hitSlop in React Native, Semantics in Flutter.",
      },
      {
        h: "Keeping brand choices",
        p: "Taste findings have severity suggest: they are listed, never fail a run, and are not auto-fixed. If your brand uses emoji icons or a gradient on purpose, add it to style.allow in lookci.yml.",
      },
      {
        h: "Limits",
        p: "Contrast skips text over photos and gradients. On iOS today Maestro reports roles only for text fields, so button-level a11y checks arrive when it exposes more.",
      },
    ],
    promptTitle: "Prompt: slop pass on my current screens",
    prompt: `Run a slop pass on this app with lookci (${INSTALL} if it is missing).
1. lookci capture, then review with the lookci MCP tool.
2. Group the findings by screen and number them #1, #2, …
3. Fix every error and warn finding in code. List suggest findings as questions and leave them unchanged.
4. Capture and review again, at most 3 times, then show me the annotated image for each changed screen.
5. Never run lookci accept.`,
  },
  {
    slug: "ios-visual-testing-claude-code-cursor-codex",
    title: "Visual testing for iOS with Claude Code, Cursor and Codex",
    description: "Add lookci as an MCP server to Claude Code, Cursor or Codex with one command, and let the agent capture, diff and review your iOS screens.",
    answer:
      "Add the lookci MCP server to your agent, then ask it to capture, diff and review your iOS screens. In Claude Code run claude mcp add --scope user lookci -- lookci mcp, in Codex run codex mcp add lookci -- lookci mcp, and in Cursor open the install deeplink on the lookci home page. First install the CLI with npm i -g github:ychetra/lookci. The agent then calls capture, diff, screen, audit, review and explain_intent, and you stay in charge of lookci accept.",
    sections: [
      {
        h: "Steps",
        list: [
          `Install: ${INSTALL}. You need macOS, an Xcode simulator, Node 22.18+, Maestro 2.x and Java 17+.`,
          "In your app run lookci init, point app.ios at your simulator build and flows at your Maestro folder.",
          "Register the MCP server: claude mcp add --scope user lookci -- lookci mcp (Claude Code), codex mcp add lookci -- lookci mcp (Codex), agy mcp add lookci -- lookci mcp (Antigravity), or the Cursor and VS Code deeplinks on the home page.",
          "Run lookci capture and lookci accept yourself once to set the first baseline.",
          "Change some UI and ask the agent to check it.",
        ],
      },
      {
        h: "What the agent can and cannot do",
        p: "Six tools: capture, diff, screen, audit, review, explain_intent. There is no approve tool. The agent fixes findings and explains intended changes in one sentence; you review the run (lookci review writes a local HTML page) and run lookci accept.",
      },
      {
        h: "Modes",
        p: "YOLO is the default: the agent fixes every finding and re-reviews, up to 3 loops. Review mode, set with mode: review in lookci.yml, walks one screen at a time and lets you pick which numbered finding to fix. When a fix has more than one reasonable look, the agent shows 2–4 small HTML prototypes (A–D, one trade-off each) and waits for your pick: per screen in Review mode, in one round at the end in YOLO.",
      },
      {
        h: "If the client cannot find lookci",
        p: "GUI clients often lack your shell PATH. Run which lookci and use that absolute path as the command in the MCP config.",
      },
    ],
    promptTitle: "Prompt: check my last change",
    prompt: `I changed UI in this repo. Use the lookci MCP tools to check it:
capture (use affectedSince main if lookci.yml has an affected map), diff, then review.
For each CHANGED screen decide intended or regression. Fix regressions and capture again.
For intended changes call explain_intent with one sentence I can verify against the image.
Show me the annotated image for each changed screen, then stop. Do not run lookci accept.`,
  },
];
