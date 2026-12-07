# lookci handoff

Continue on `feat/review-checks` in the private `ychetra/lookci` repository. [PR #3](https://github.com/ychetra/lookci/pull/3) contains the MCP review, site improvements, paid-pilot brief, and this handoff. The PR is open against `main`.

## Start on the other Mac

Use a GitHub account with access to the private repository. For a new checkout, run:

```sh
git clone --branch feat/review-checks https://github.com/ychetra/lookci.git
cd lookci
```

For an existing checkout whose `origin` is `ychetra/lookci`, run:

```sh
git fetch origin
git switch feat/review-checks
git pull --ff-only
```

Use Node 22.18 or later. The CLI and site have separate lockfiles.

```sh
npm ci
npm test
npm run typecheck
npm --prefix site ci
npm --prefix site run check
npm --prefix site run dev
```

Open the local URL printed by Astro. For live capture, follow the [CLI and MCP quickstart](README.md#quickstart-from-source) with Xcode, an iOS Simulator, Maestro, and a simulator build of your app. Use a local `lookci.yml` based on the [example config](examples/lookci.yml). Create a baseline for the new machine's simulator fingerprint. Runtime captures and baselines belong in the app checkout's ignored `.lookci/` directory.

## Start here

| Item | State |
| --- | --- |
| [PR #3](https://github.com/ychetra/lookci/pull/3) | Four MCP checks and the site preview are in the PR. The body records open review findings and verification. The owner decides when to merge. |
| [Issue #1](https://github.com/ychetra/lookci/issues/1) | First follow-up. Run the 50-capture stability gate on a real app and record a fix followed by a fresh capture. Try Pocketify or Daytella if Journaly still fails to launch. |
| [Issue #2](https://github.com/ychetra/lookci/issues/2) | Prepare the public CLI/MCP release after the real-app evidence. Repository visibility and npm publication need owner approval. |
| [Paid-pilot brief](docs/06-paid-pilot-outreach.md) | Outreach and both demo scripts are ready. Track written $49 commitments and retention of the required check separately. The hosted PR check, portal, and billing follow the rollout in [D14 and D18](docs/02-decision-log.md). |

The latest product commit, `5ef24ae`, passed 105 tests, TypeScript, the Astro check, and GitGuardian. The saved Journaly pair reproduced `CHANGED` in the local CLI, and replaying the original returned `unchanged`. The landing page's Swarm is a scripted preview. Live fix-and-recapture, the 50-run gate, and portal approval still need evidence.

The [decision log](docs/02-decision-log.md), [technical spec](docs/05-spec.md), and [UX cases](docs/06-ux-cases.md) cover the project decisions and acceptance criteria.
