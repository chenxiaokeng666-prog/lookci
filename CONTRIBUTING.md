# Contributing to lookci

Issues and pull requests are welcome. Spotted a wrong diff, a flaky capture, a confusing message, or a doc typo? Open an issue or send a PR.

## Report an issue

- **Bug:** use the *Bug report* template. Include your platform (macOS, Xcode and iOS simulator versions; Android is not supported yet), the command you ran, and the output. Add screenshots of the problem (the PNGs, `review.html`, or the terminal) so we can see it without reproducing it.
- **Idea:** use the *Feature request* template and describe the problem before the solution.
- **Security hole:** do not open a public issue. See [SECURITY.md](SECURITY.md).

## Send a pull request

1. Fork the repo and branch from `main`.
2. Set up (Node ≥ 22.18):

   ```sh
   npm install
   npm test && npm run typecheck && npm run build
   ```

3. Keep the change small and focused: one fix or feature per PR.
4. Add or update a test in `test/` for any behaviour change. Bug fixes start with a test that fails without the fix.
5. Keep the output deterministic. The same inputs must give the same result on every run (see *How it stays deterministic* in the [README](README.md)).
6. Show proof in the PR: **before and after**. For anything visual (a diff, `review.html`, a capture), add the screenshots or PNGs. For CLI or MCP changes, paste the command and its output on `main` and on your branch. A reviewer should see the fix without running it.
7. Open the PR against `main` and fill in the template. CI runs typecheck, tests and build on every PR.

A maintainer reviews every PR. We merge it when CI is green and the change fits the project. If it doesn't fit, we explain why.

New here? Look for [`good first issue`](https://github.com/ychetra/lookci/labels/good%20first%20issue) and [`help wanted`](https://github.com/ychetra/lookci/labels/help%20wanted).

## Before bigger changes

For a new MCP tool, a new check, or a change to output formats, open an issue first so we can agree on the design. Past decisions live in [`docs/02-decision-log.md`](docs/02-decision-log.md). [`AGENTS.md`](AGENTS.md) describes the codebase layout.

## License

By contributing, you agree that your contributions are licensed under [Apache-2.0](LICENSE), the license of this repository.
