# Site critique, one-click MCP install, competitor pricing

Reviewed 2026-12-08 against the live site https://ychetra.github.io/lookci/ (built from `site/`, deployed by `.github/workflows/pages.yml`).
Screenshots are in `/private/tmp/claude-501/-Users-macbookpro-Desktop-lookci/3ba58979-adcf-4999-ac98-51dbba33cb9a/scratchpad/site-review/`, called `$S` below. That folder is session scratch, so copy anything worth keeping.

| Shot | File |
|---|---|
| Home, desktop 1440 (full page, plus 1120 px slices) | `$S/home-desktop.jpg`, `$S/hd-0..3.jpg` |
| Home, mobile 390 (full page, plus slices) | `$S/home-mobile.jpg`, `$S/hm-0..5.jpg` |
| Hero after 7 s (swarm), hero in Diff mode | `$S/hero-swarm-7s.jpg`, `$S/hero-diff.jpg` |
| /docs, /docs/mcp | `$S/docs-desktop.jpg` (`dd-*`), `$S/mcp-desktop.jpg` (`md-*`) |
| Competitors | `$S/comp-{argos,chromatic,percy,maestro,resend,emerge,sentry-snapshots}.jpg`, `$S/top-*.jpg` |
| Competitor pricing (viewport shot plus page text) | `$S/pricing-{argos,chromatic,percy,maestro,sentry}.{jpg,txt}` |

Verdict: the visual craft is good (type, spacing, dark/light, a real app in the demo). The problems are in the funnel. Every CTA leads to a form that throws the email away. Agent setup takes several manual steps. The demo hides its payoff below the fold. Pricing sells tiers that don't exist yet.

## Top 10 problems, ranked by impact

1. **The waitlist drops every submission.** Five CTAs lead to `#waitlist`: header "Get access", hero "Join design partners" and the three pricing "Join" buttons. The form only POSTs when `PUBLIC_WAITLIST_URL` is set at build time (`site/src/pages/index.astro:8`, `:235`). `pages.yml:44-47` sets only `SITE_URL` and `SITE_BASE`, so the live `data-endpoint=""`. Submit then shows "Sign-ups open soon. Watch the GitHub repo" and discards the email (`index.astro:477-479`). Nothing is sent to PostHog either. The POST body also claims `source: "lookci.dev"` (`:488`), but the site runs on github.io.
   **Fix:** set `PUBLIC_WAITLIST_URL` in `pages.yml` to a real collector, such as a Formspree/Tally/Supabase endpoint that accepts the JSON body. Alternatively, call `posthog.capture('waitlist_submitted', {stack, $set:{email}})` in the submit handler. Until one is live, relabel the CTAs "Star on GitHub" or "Install".
2. **No one-click agent setup.** The tabs show a command only for Claude Code. Codex shows a TOML file and Antigravity a JSON file to edit by hand (`index.astro:44-48`, `docs/mcp.astro:16-26`). The required install step is 12.5 px grey text under the block (`index.astro:195`). SKILL.md is a separate copy-paste (`mcp.astro:125-129`).
   **Fix:** see "One-click install" below. Make the primary button "Copy setup prompt" (the Resend pattern) and use one-line commands for every agent.
3. **The hero demo hides its payoff.** At 1440×900 the phone fills the fold, and the changed stats grid sits below it (`$S/hd-0.jpg`, `$S/hero-diff.jpg`). On first paint the phone looks unchanged, and all four findings say "queued". The mode list and findings are bottom-aligned (`DiffWorkbench.astro:166-167`), so they float beside empty space. Four modes (Swarm/Slide/Diff/Mask, `:5-10`) compete for attention.
   **Fix:** show baseline | PR side by side (Argos and Chromatic do this) with the diff overlay on by default. Crop the frame to the changed region, or set `.wb-phone` (`:225`) to about 240 px so the red diff is above the fold. Keep at most two modes and make Swarm a secondary "Agents" tab.
4. **The primary CTA is a waitlist, though the product installs today.** "Join design partners" (`index.astro:77`) and "Get access" (`Header.astro:67`) promise a portal that "ships in M2" (`:224`). The installable CLI and MCP server get a grey footnote.
   **Fix:** make the primary hero CTA "Copy setup prompt" or "Install (Claude Code / Codex / Antigravity)". Make the waitlist the secondary CTA, labelled "Hosted portal: join design partners".
5. **The six-tools diagram breaks.** `.loop-agent` defines 5 grid columns for 6 tools (`index.astro:347`). `explain_intent` wraps to a second row, and the `.loop-node + .loop-node::before` connector (`:349-356`) dangles off its left edge (`$S/hd-2.jpg`). The connectors also suggest an order the tools don't have.
   **Fix:** use a 3×2 grid grouped by verb (Look: `capture` `screen` · Judge: `diff` `audit` `review` · Talk: `explain_intent`), with no connectors. Keep the dashed "agent stops" gate as a full-height divider and put `lookci accept` (lock icon, "human only") in its own column spanning both rows. A stronger option is a short agent-transcript mock: agent calls capture → diff → review → explain_intent → "Waiting for a human: `lookci accept`". That shows the loop instead of naming it.
6. **Pricing sells vapor and confuses.** There are two $0 cards (OSS and Free). Three paid tiers point at the broken waitlist. Each tier has two bullets, so nothing says what's gated. The "Apache-2.0" card sits next to an "FSL-1.1-ALv2" footnote (`index.astro:50-55`, `:201-225`).
   **Fix:** before M2, show "Open source (now)" and "Hosted (planned · design-partner pricing)", and label the planned tiers "Planned" with a "Reserve" CTA. Then gate on what competitors gate (see the pricing table): portal, required PR check, history, team review, Slack, SSO, managed Mac minutes.
7. **The real output appears nowhere.** No `lookci diff` terminal output (`~ button "Save" → "Submit"`), no `review.html` screenshot, no PR-check mock. Every competitor leads with its review UI (`$S/top-argos.jpg`, `$S/top-chromatic.jpg`).
   **Fix:** in "How it works", replace the 3 small phones and 8 chips (`index.astro:113-149`) with one real `review.html` screenshot plus the semantic diff text. That text is lookci's differentiator: a11y-tree diffs, not just pixels.
8. **The MCP docs diagram shows the wrong mechanism.** Agent → lookci mcp → iOS Simulator → wall → Human (`mcp.astro:47-77`) reads as if the human acts on the simulator. In reality the human reads the diff or review and runs `accept`, which writes baselines.
   **Fix:** make it two lanes. Agent lane: agent ⇄ lookci mcp ⇄ simulator, producing a run. Human lane: the run goes to `review.html` or `lookci diff`, then `lookci accept`, then baselines. The wall sits between the run and the baselines.
9. **SKILL.md is a wall of text.** The whole skill is dumped as one tall code block (`mcp.astro:128`, `$S/md-1.jpg`), the longest prose on either docs page. Users shouldn't need to read it.
   **Fix:** install it with the plugin (below). Show a 3-line summary, a "Copy" button and a `<details>` toggle. The rest of the docs is already terse and visual. A ~25-line YAML block plus an 8-card grid is fine.
10. **The proof strip uses insider metrics, and the page is sparse.** "121 ms per accessibility tree vs 13.2 s via CLI" and "0 changed pixels" (`index.astro:11-16`) mean nothing to a buyer. Section padding of up to 8rem (`styles/global.css:146`) leaves big empty bands (`$S/hd-2.jpg`, `$S/hd-3.jpg`). There's no social proof (no GitHub stars, no "used by").
    **Fix:** use buyer outcomes such as "5 screens reviewed in 35 s", "pixel + a11y in one pass", "works with your Maestro flows", "$0 self-hosted". Add a live GitHub star count (Maestro shows 16.7k in its nav). Cap padding at about 6rem.

Minor: the mobile header keeps only "Docs" plus the CTA, which is fine. Swarm bubbles read "Example fix" in green (`DiffWorkbench.astro:92`, `:147`), which can look like lookci auto-patches code; consider "Suggested fix".

## One-click MCP install formats

Researched from vendor docs on 2026-12-08 by a research sub-agent; I didn't open these links in the apps. lookci isn't on npm, so a client that spawns `lookci` needs it on its PATH. GUI clients often lack shell PATH, so the `npx -y github:ychetra/lookci mcp` form is safer in deeplinks. It builds on first run, and Codex's default `startup_timeout_sec` of 10 s may be too short. Publishing to npm fixes both problems.

| Agent | Exact command / deeplink (for lookci) | Doc |
|---|---|---|
| Claude Code CLI | `claude mcp add --scope user lookci -- lookci mcp` | https://code.claude.com/docs/en/mcp |
| Claude Code JSON | `claude mcp add-json lookci '{"type":"stdio","command":"lookci","args":["mcp"]}' --scope user` | same |
| Claude Code plugin (MCP + SKILL.md in one step) | `claude plugin install lookci --marketplace ychetra/lookci` (needs `.claude-plugin/marketplace.json` plus a plugin dir holding `.mcp.json` and `skills/lookci/SKILL.md`; the repo has neither yet) | https://code.claude.com/docs/en/plugin-marketplaces |
| Claude Code deeplink | `claude-cli://open?q=<urlencoded prompt>` pre-fills a prompt only and can't install. GitHub strips the scheme. | https://code.claude.com/docs/en/deep-links.md |
| Codex CLI | `codex mcp add lookci -- lookci mcp` (or `[mcp_servers.lookci] command="lookci" args=["mcp"]`; raise `tool_timeout_sec`, default 60, for captures) | https://learn.chatgpt.com/docs/extend/mcp?surface=cli |
| Antigravity | `agy mcp add lookci -- lookci mcp`, or `mcpServers` in `~/.gemini/config/mcp_config.json`. Its only deeplink is for plugins: `antigravity://customizations/marketplaces/<mkt>/plugins/<name>` | https://antigravity.google/docs/mcp |
| Cursor | `cursor://anysphere.cursor-deeplink/mcp/install?name=lookci&config=eyJjb21tYW5kIjoibG9va2NpIiwiYXJncyI6WyJtY3AiXX0%3D` (`config` = URL-encoded base64 of `{"command":"lookci","args":["mcp"]}`; Cursor asks before installing) | https://cursor.com/docs/context/mcp/install-links |
| Cursor web link + badge | `[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/install-mcp?name=lookci&config=…)` (answers HTTP 200 but isn't in current docs: unverified) | — |
| VS Code / Copilot | `vscode:mcp/install?` + `encodeURIComponent('{"name":"lookci","type":"stdio","command":"lookci","args":["mcp"]}')`. https wrapper: `https://vscode.dev/redirect?url=<encoded vscode: link>`. CLI: `code --add-mcp '<same json>'` | https://code.visualstudio.com/docs/copilot/guides/mcp-developer-guide |
| Claude Desktop | `.mcpb` bundle (`npx @anthropic-ai/mcpb init && mcpb pack`); users double-click it. No URL deeplink. | https://claude.com/docs/connectors/building/mcpb |
| Gemini CLI | `gemini extensions install https://github.com/ychetra/lookci` (bundles MCP + skill). Its own docs say Antigravity CLI replaced it on 2026-06-18, so it's low priority. | https://geminicli.com/docs/extensions/reference/ |
| Goose | `goose://extension?cmd=npx&arg=-y&arg=github%3Aychetra%2Flookci&arg=mcp&id=lookci&name=lookci&timeout=300` (`cmd` must be npx/uvx/docker, so `lookci` isn't allowed) | https://goose-docs.ai/docs/getting-started/using-extensions |
| Smithery | Avoid it. The CLI shut down on 2026-10-31 (smithery.ai/future). | — |

**Recommended "one click" for the home page** (`index.astro:178-195`):

1. A big **"Copy setup prompt"** button. Resend's hero does this with "Setup prompt" (`$S/top-resend.jpg`); Cloudflare publishes `developers.cloudflare.com/agent-setup/prompt.md`. It copies a prompt the agent can execute, roughly: *"Set up lookci in this repo. Run `npm i -g github:ychetra/lookci`. Register the MCP server for yourself (Claude Code: `claude mcp add --scope user lookci -- lookci mcp`; Codex: `codex mcp add lookci -- lookci mcp`; Antigravity: `agy mcp add lookci -- lookci mcp`). Save https://…/SKILL.md to skills/lookci/SKILL.md. Run `lookci init`, point app.ios and flows at my build and Maestro folder, run `lookci capture`, then stop and tell me to run `lookci accept`."* One prompt covers all three agents, because the agent picks its own line.
2. Under it, one-line tabs (Claude Code / Codex / Antigravity) that each copy a single command, with install and MCP add chained by `&&`.
3. "Add to Cursor" and "Add to VS Code" badges using the deeplinks above. They're cheap reach beyond the three named agents.
4. Later, a Claude Code plugin in this repo, so `/plugin install lookci` brings the MCP server and the skill in one step.

## Competitor patterns worth stealing

| Reference | Patterns |
|---|---|
| **Argos CI** (`$S/top-argos.jpg`) | 1) The hero image is the real review UI: baseline and changes side by side, red diff, a reviewer comment. 2) The subhead names its agent story ("…obvious to your team and your AI agents"), and there's a "For AI Agents" product page. 3) The pricing page has a usage calculator and "Compare vs Percy/Chromatic" pages in the footer, which are good for SEO. |
| **Chromatic** (`$S/top-chromatic.jpg`) | 1) A Develop → Test → Deliver rail with real component snapshots ticking green. 2) "UI Testing for devs & agents" plus a three-card Visual / Accessibility / Interaction grid. lookci can claim Visual + A11y the same way. 3) A top banner promotes a live event on reviewing UI changes with agents, which shows the category is heading here. |
| **Percy / BrowserStack** (`$S/top-percy.jpg`) | 1) An annotated product screenshot with hand-drawn callouts ("Device Selection", "App Pages"). 2) A launch banner. 3) Logo wall right after the hero. Avoid its heavy cookie wall and generic copy. |
| **Maestro** (`$S/top-maestro.jpg`) | 1) Two hero CTAs: "Download" and **"Install MCP"**, a first-class MCP CTA (it links to docs.maestro.dev/get-started/maestro-mcp). 2) A GitHub star count in the nav (16.7k). 3) "Maestro in action": a phone beside a YAML flow ticking step by step. lookci should borrow this, adding a takeScreenshot line that becomes a diff. |
| **Sentry Snapshots** (ex-Emerge; `$S/comp-sentry-snapshots.jpg`) | Emerge Tools shuts down 2026-12-31 (`$S/comp-emerge.jpg`), and snapshot testing now lives in Sentry as a **beta**: upload images from any tool, it diffs against git-derived baselines, posts a GitHub check and gets approved in the PR. 1) A five-step "How it works" list. 2) A dedicated "Agentic workflow" page via Sentry MCP. 3) Platform-specific recipes for iOS, Android and Flutter. It's a direct mobile competitor with zero capture, which is lookci's opening. |
| **Resend** (`$S/top-resend.jpg`) | 1) A **"Setup prompt"** copy button next to "Get started" in the hero (the one-click pattern the owner wants). 2) A huge, confident headline with a two-line subhead and nothing else above the fold. 3) A logo wall plus "Integrate tonight" leading straight into code. |

## Competitor pricing (checked live 2026-12-08)

| Product | Free tier | Paid tiers | What's gated behind paid |
|---|---|---|---|
| **Argos** | Hobby $0: 5,000 screenshots/mo, CLI/API "agent-ready", flaky detection, GitHub/GitLab, 30-day share links | Pro from **$100/mo** (35k screenshots, then $0.004 each; Storybook $0.0015). GitHub SSO +$50/mo, SAML+SCIM +$200/mo. Enterprise custom. | **Team collaboration and reviews**, audit log, 1-year retention, private deployments, custom domains, **Slack/Teams notifications**, Pro support, SSO |
| **Chromatic** | $0: 5,000 snapshots, **Chrome only**, unlimited users/projects, Git/CI | Starter **$179/mo** (35k, then $0.008); Pro **$399/mo** (85k); Enterprise custom | **Safari/Firefox/Edge** (Starter+), custom domain (Pro), **unlimited accessibility usage**, SSO, custom Git, SLA, data retention (Enterprise) |
| **Percy** (BrowserStack) | $0: 5,000 screenshots/mo, unlimited users, 1-month history | Desktop **$199/mo** annual (10k, then $0.036); Desktop & Mobile **$599/mo** (25k, then $0.048); Enterprise add-on | **Real mobile devices** and mobile browsers ($599 tier), 1-year history, "Visual Review Agent", advanced sensitivity; SSO, access control and SLA in Enterprise |
| **Maestro** | Local: free/OSS (CLI, Studio, **MCP**, self-healing with local agents) | Cloud **$250/device/mo** (by concurrency); Enterprise custom | **Hosted iOS/Android devices**, parallel runs, reporting, **CI and PR/MR integration**; SSO and managed tests in Enterprise |
| **Sentry Snapshots** | Beta; no snapshot line on sentry.io/pricing (Developer $0 includes "CLI and MCP access") | Team $29/mo, Business $89/mo (platform plans) | Not priced yet. GitHub status checks and PR comments come with the integration. |

**What people pay for:** (1) the **hosted review UI with a team approval flow and a required PR check**; (2) **history and retention**; (3) **more volume** (screenshots or devices); (4) **real devices / managed runners and parallelism**, the biggest-ticket item (Percy $599, Maestro $250/device); (5) **SSO/SCIM/audit**, sold as an add-on or Enterprise; (6) Slack notifications. Local CLI, diffing and MCP are free everywhere.

lookci's planned Team $49 (portal + required check) and Pro $199 (managed Mac minutes) line up with this. $49 undercuts all of them, and "per Mac minute" is easier to read than Maestro's per-device price. Spell out the gates on the cards: required PR check, history days, reviewers, Slack, SSO.
