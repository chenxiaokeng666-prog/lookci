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
  /** Groups the guides index. Plain answers when absent. */
  kind?: "compare" | "recipe";
  /** Comparison table: first column is the row label. */
  table?: { head: string[]; rows: string[][] };
  /** Rival or partner docs each fact was taken from. */
  sources?: { label: string; url: string }[];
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
        p: "lookci exposes no approve tool. Only a human writes baselines, with the CLI command lookci accept or the Accept button in lookci review --serve, and the skill tells agents never to do either. An agent that could approve its own baselines would accept its own bugs.",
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
  {
    slug: "lookci-vs-swift-snapshot-testing",
    kind: "compare",
    title: "lookci vs swift-snapshot-testing",
    description: "swift-snapshot-testing snapshots single views inside unit tests. lookci reviews whole app screens from Maestro flows and gives agents an MCP loop.",
    answer:
      "swift-snapshot-testing (Point-Free) renders a view or view controller inside an XCTest or Swift Testing test and compares it with a recorded reference image or text dump. lookci runs your app's Maestro flows on a pinned simulator and compares whole screens by pixels and by accessibility tree, then runs 11 review checks, with an MCP server for coding agents. Use swift-snapshot-testing for fast per-component snapshots in unit tests; use lookci for full screens in the running app with no test code. They work side by side.",
    table: {
      head: ["", "lookci", "swift-snapshot-testing"],
      rows: [
        ["What it captures", "Whole app screens, from takeScreenshot steps in Maestro flows", "A view or view controller rendered in a unit test"],
        ["Platforms", "iOS simulator; Android emulator in preview", "Any Swift platform (iOS, macOS, tvOS…)"],
        ["Code in your app's tests", "None", "A Swift test per snapshot"],
        ["Comparison", "Pixels and accessibility tree (button \"Save\" → \"Submit\")", "Pixels (.image) or text strategies (.recursiveDescription, .json, .dump)"],
        ["Accessibility checks", "Built in: missing labels, small targets, truncation, contrast", "Not built in; the README points to AccessibilitySnapshot"],
        ["Updating references", "A human runs lookci accept", "First run records; re-record with record: .all or .failed"],
        ["AI agent interface", "MCP server: capture, diff, screen, audit, review, explain_intent", "None"],
        ["License", "Apache-2.0", "MIT"],
      ],
    },
    sections: [
      {
        h: "When to pick which",
        list: [
          "Pick swift-snapshot-testing to lock down one component in many states (sizes, traits, data) in milliseconds, inside the test target you already run.",
          "Pick lookci to check real navigation, real data loading and the screens a user actually sees, or to let a coding agent check its own UI change before you look.",
          "Both: component snapshots in unit tests, lookci on the five to twenty screens that matter, in CI on a macOS runner.",
        ],
      },
    ],
    sources: [
      { label: "swift-snapshot-testing README", url: "https://github.com/pointfreeco/swift-snapshot-testing" },
      { label: "AccessibilitySnapshot", url: "https://github.com/cashapp/AccessibilitySnapshot" },
    ],
    promptTitle: "Prompt: add lookci next to my snapshot tests",
    prompt: `This repo uses swift-snapshot-testing for components. Keep those tests.
Add lookci for whole screens: run lookci init, point app.ios at the simulator build,
and write one Maestro flow with takeScreenshot steps for the 3 most-used screens.
Then use the lookci MCP tools: capture, diff, review. Do not run lookci accept.`,
  },
  {
    slug: "lookci-vs-paparazzi-roborazzi",
    kind: "compare",
    title: "lookci vs Paparazzi and Roborazzi",
    description: "Paparazzi and Roborazzi render Android UI on the JVM without a device. lookci captures real screens from Maestro flows and diffs them by pixels and accessibility tree.",
    answer:
      "Paparazzi (Cash App) and Roborazzi render Android Views or Compose on the JVM, Paparazzi with no device or emulator and Roborazzi through Robolectric, and compare the result with golden images in a Gradle task. lookci runs Maestro flows on a real emulator or simulator, so it sees the whole app as it runs, and compares by pixels and by accessibility tree with 11 review checks and an MCP server for agents. The JVM tools are faster and need no emulator; lookci needs one but covers full screens with no test code. lookci's Android support is in preview.",
    table: {
      head: ["", "lookci", "Paparazzi", "Roborazzi"],
      rows: [
        ["Where it renders", "Real emulator or simulator, driven by Maestro", "JVM, no device or emulator", "JVM, through Robolectric"],
        ["Platforms", "iOS; Android in preview", "Android", "Android"],
        ["Code in your app's tests", "None", "A JUnit test per snapshot", "A JUnit / Robolectric test per snapshot"],
        ["Comparison", "Pixels and accessibility tree", "Pixels", "Pixels, with changeThreshold"],
        ["Record and verify", "lookci capture, diff; a human accepts there (review --serve) or runs lookci accept", "recordPaparazziDebug, verifyPaparazziDebug", "recordRoborazziDebug, compareRoborazziDebug, verifyRoborazziDebug"],
        ["Accessibility", "Built-in checks (labels, 48 dp targets, truncation, contrast)", "See its docs", "Separate accessibility-checks module"],
        ["AI agent interface", "MCP server", "None", "Docs skill (npx skills add takahirom/roborazzi); experimental AI image assertions"],
        ["License", "Apache-2.0", "Apache-2.0", "Apache-2.0"],
      ],
    },
    sections: [
      {
        h: "When to pick which",
        list: [
          "Pick Paparazzi or Roborazzi for many component states in CI with no emulator, on Linux runners.",
          "Pick lookci for whole screens after real navigation and data, for one tool across iOS and Android, or for an agent that checks its own UI change.",
          "Both: golden tests per component, lookci on the key screens.",
        ],
      },
    ],
    sources: [
      { label: "Paparazzi README", url: "https://github.com/cashapp/paparazzi" },
      { label: "Roborazzi README", url: "https://github.com/takahirom/roborazzi" },
    ],
    promptTitle: "Prompt: add lookci next to my golden tests",
    prompt: `This Android repo has Paparazzi or Roborazzi tests. Keep them.
Add lookci for whole screens: run lookci init, set device.android.avd and app.android,
write one Maestro flow with takeScreenshot steps for the 3 most-used screens,
then use the lookci MCP tools (capture with platform android, diff, review). Do not run lookci accept.`,
  },
  {
    slug: "lookci-vs-percy",
    kind: "compare",
    title: "lookci vs Percy (App Percy)",
    description: "App Percy is BrowserStack's hosted visual testing for native apps on real devices. lookci is a local, free CLI and MCP server that diffs pixels and accessibility trees.",
    answer:
      "App Percy is BrowserStack's hosted visual testing for native iOS and Android apps: your Appium, Espresso, XCUITest or Maestro tests send screenshots from real devices and simulators to the Percy cloud, where a team reviews and approves changes in a dashboard with pull request status checks. lookci runs on your Mac with no account: it captures screens from Maestro flows on a pinned simulator, diffs pixels and the accessibility tree, runs 11 checks and gives coding agents an MCP loop. Pick Percy for a real-device cloud and team dashboard; pick lookci for local, free, agent-first review.",
    table: {
      head: ["", "lookci", "App Percy"],
      rows: [
        ["Where it runs", "Your Mac or a macOS CI runner", "BrowserStack cloud"],
        ["Devices", "iOS simulator; Android emulator in preview", "Real iOS and Android devices and simulators"],
        ["Capture", "Maestro flows you already have", "SDK calls in Appium, Espresso, XCUITest, Maestro and other frameworks"],
        ["Comparison", "Pixels and accessibility tree, plus 11 deterministic checks", "Visual diff in the Percy dashboard"],
        ["Review and approval", "Local review.html; a human accepts there (review --serve) or runs lookci accept", "Dashboard review and approval, PR status checks"],
        ["AI", "MCP server for coding agents; no approve tool", "Percy AI Agents summarise changes"],
        ["Account", "None; screenshots never leave your machine", "BrowserStack account"],
        ["Price and license", "Free, Apache-2.0", "Commercial service"],
      ],
    },
    sections: [
      {
        h: "When to pick which",
        list: [
          "Pick App Percy for many real devices, a shared dashboard and approvals across a team.",
          "Pick lookci when screenshots must stay local, when you want text that says what changed (a renamed button, a removed label), or when a coding agent checks its own work.",
        ],
      },
    ],
    sources: [
      { label: "App Percy docs", url: "https://www.browserstack.com/docs/app-percy" },
      { label: "Percy docs", url: "https://www.browserstack.com/docs/percy" },
    ],
    promptTitle: "Prompt: try lookci locally",
    prompt: `Set up lookci in this repo without changing the existing visual tests:
run lookci init, point app.ios at the simulator build and flows at the Maestro folder.
Then use the lookci MCP tools: capture, diff, review, and show me the annotated images.
Do not run lookci accept.`,
  },
  {
    slug: "lookci-vs-ui-verify",
    kind: "compare",
    title: "lookci vs UI Verify",
    description: "UI Verify is a hosted visual testing service with a remote MCP server. lookci is a local CLI and MCP server that captures mobile screens itself and never lets an agent accept.",
    answer:
      "UI Verify is a hosted service: it renders Storybook, Playwright, Vitest or Bun captures in its cloud, or takes screenshots you upload (the path for native and React Native apps), diffs them against the default-branch baseline with an AI judge, and exposes a remote MCP server whose tools let an agent review and accept changes (branch-scoped; CI is the only path to the main baseline). lookci runs locally: it drives your app with Maestro on a pinned simulator, captures the screens itself, diffs pixels and accessibility tree with 11 deterministic checks, and has no accept tool for agents. Pick by where you want screenshots to live and who may accept.",
    table: {
      head: ["", "lookci", "UI Verify"],
      rows: [
        ["Where it runs", "Your Mac or a macOS CI runner", "Hosted cloud; MIT-licensed client packages"],
        ["Mobile capture", "Captures itself from Maestro flows on a pinned simulator", "Uploads screenshots your harness makes (npx uiverify upload --screenshots)"],
        ["Web capture", "No", "Storybook, Playwright, Vitest, Bun"],
        ["Comparison", "Pixels and accessibility tree, plus 11 deterministic checks", "Cloud pixel diff with an AI judge"],
        ["MCP server", "Local stdio, 6 tools", "Remote (https://uiverify.ai/mcp), 10 tools"],
        ["Can an agent accept?", "No: only a human writes baselines, with lookci accept or the Accept button in review --serve", "Yes, review_diff and accept_build, for a branch-scoped preview baseline"],
        ["Account", "None", "Login or API key"],
        ["CI gate", "diff exits 1 on any change", "GitHub check on the PR"],
      ],
    },
    sections: [
      {
        h: "When to pick which",
        list: [
          "Pick UI Verify for web components and a hosted PR check with team review.",
          "Pick lookci for native mobile screens captured on a pinned device, for text diffs of what changed, or when baselines must never be accepted by an agent.",
        ],
      },
    ],
    sources: [
      { label: "UI Verify README", url: "https://github.com/uiverify/uiverify" },
      { label: "UI Verify site", url: "https://uiverify.ai" },
    ],
    promptTitle: "Prompt: try lookci locally",
    prompt: `Set up lookci in this mobile repo: run lookci init, point app.ios at the simulator build
and flows at the Maestro folder. Then use the lookci MCP tools: capture, diff, review.
Show me the annotated image for each changed screen. Do not run lookci accept.`,
  },
  {
    slug: "lookci-with-maestro",
    kind: "recipe",
    title: "Pair lookci with Maestro MCP",
    description: "Maestro MCP lets an agent write and run flows. lookci turns each takeScreenshot step into a screen it diffs and reviews.",
    answer:
      "lookci already runs on Maestro: every takeScreenshot step in your flows is a screen it captures, diffs and reviews. Add Maestro's own MCP server and the agent can also write and debug the flows, so one session goes from \"cover the settings screen\" to a reviewed capture.",
    sections: [
      {
        h: "Setup",
        list: [
          "Maestro MCP: claude mcp add maestro -- maestro mcp (needs Maestro installed).",
          "lookci MCP: claude mcp add --scope user lookci -- lookci mcp.",
          "In lookci.yml, flows points at the folder the agent writes flows into.",
        ],
      },
      {
        h: "Who does what",
        list: [
          "Maestro writes and runs the flow until it reaches the screen reliably.",
          "lookci pins the device (status bar, locale, appearance, motion), waits for the screen to settle, and compares it with the baseline a human accepted.",
          "Maestro's assertScreenshot also compares images; lookci adds the accessibility-tree diff, the 11 checks and per-device baselines.",
        ],
      },
    ],
    sources: [
      { label: "Maestro MCP docs", url: "https://docs.maestro.dev/get-started/maestro-mcp" },
      { label: "Maestro", url: "https://github.com/mobile-dev-inc/maestro" },
    ],
    promptTitle: "Prompt: cover a screen and review it",
    prompt: `Use the Maestro MCP tools to write a flow that opens the Settings screen
and ends with takeScreenshot: settings. Save it in the flows folder from lookci.yml.
Then use the lookci MCP tools: capture with screens settings, diff, review.
Fix error and warn findings. Do not run lookci accept.`,
  },
  {
    slug: "lookci-with-mobile-mcp",
    kind: "recipe",
    title: "Pair lookci with mobile-mcp",
    description: "mobile-mcp lets an agent tap through a simulator or device. lookci gives it a pinned, repeatable capture and a review to check its work.",
    answer:
      "mobile-mcp lets an agent drive an iOS simulator or Android emulator by its accessibility tree: tap, type, swipe and read the screen. That is good for exploring and reproducing a bug. lookci is the repeatable part: once the path is known, it becomes a Maestro flow, and lookci captures it on a pinned device and reviews it against a baseline.",
    sections: [
      {
        h: "Setup",
        list: [
          "mobile-mcp: claude mcp add mobile-mcp -- npx -y @mobilenext/mobile-mcp@latest. It sends telemetry unless MOBILEMCP_DISABLE_TELEMETRY is set.",
          "lookci MCP: claude mcp add --scope user lookci -- lookci mcp.",
        ],
      },
      {
        h: "Who does what",
        list: [
          "mobile-mcp: explore the app, find the screen, reproduce the bug.",
          "The agent writes the path as a Maestro flow with a takeScreenshot step.",
          "lookci: capture, diff and review that screen the same way every time, before and after the fix.",
        ],
      },
    ],
    sources: [{ label: "mobile-mcp README", url: "https://github.com/mobile-next/mobile-mcp" }],
    promptTitle: "Prompt: reproduce, then lock it down",
    prompt: `Use mobile-mcp to find the screen where the bug shows. Write the steps as a Maestro flow
ending in takeScreenshot, in the flows folder from lookci.yml.
Fix the bug, then use the lookci MCP tools: capture that screen, diff, review.
Do not run lookci accept.`,
  },
  {
    slug: "lookci-with-mobilebuildmcp",
    kind: "recipe",
    title: "Pair lookci with MobileBuildMCP",
    description: "lookci never builds your app. MobileBuildMCP builds it, then lookci captures and reviews the screens.",
    answer:
      "lookci never builds your app; it installs the .app you point it at. MobileBuildMCP (Sentry, formerly XcodeBuildMCP) gives the agent build and test tools for Xcode projects. Together the agent builds, then captures, diffs and reviews the real screens, in one loop.",
    sections: [
      {
        h: "Setup",
        list: [
          "MobileBuildMCP: claude mcp add mobilebuildmcp -- npx -y mobilebuildmcp@latest mcp. Needs macOS 14.5+ and Xcode 16+.",
          "lookci MCP: claude mcp add --scope user lookci -- lookci mcp.",
          "In lookci.yml, app.ios is the path of the simulator .app the build produces.",
        ],
      },
      {
        h: "The loop",
        list: [
          "Build for the simulator with MobileBuildMCP.",
          "capture, diff, review with lookci.",
          "Fix findings, rebuild, capture again (at most 3 loops).",
        ],
      },
    ],
    sources: [{ label: "MobileBuildMCP README", url: "https://github.com/getsentry/MobileBuildMCP" }],
    promptTitle: "Prompt: build, then review",
    prompt: `Build the app for the iOS simulator with the MobileBuildMCP tools and tell me the .app path.
Make sure app.ios in lookci.yml points at it. Then use the lookci MCP tools: capture, diff, review.
Fix error and warn findings, rebuild and capture again, at most 3 loops. Do not run lookci accept.`,
  },
];
