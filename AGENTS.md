# lookci

Deterministic visual review for real mobile app screens: CLI + MCP server (Apache-2.0). Specs live in `docs/`; `docs/02-decision-log.md` is the source of truth for decisions (D1–D14) and `docs/05-spec.md` for behaviour.

## Working here

- Test first: one failing test in `test/<module>.test.ts`, then the code. `npm test`, `npm run typecheck` and `npm run build` must all pass.
- Source is TypeScript run by Node directly: erasable syntax only (no enums, namespaces, parameter properties) and `.ts` extensions in relative imports.
- Pure modules stay pure (see the layout in `docs/05-spec.md` §7); shell access goes through the injected `Exec` in `src/capture.ts` so tests run on Linux CI with a fake Mac.
- Known limits are marked `shortcut: <limit>, <when to upgrade>`. Read them before changing a module.
- The MCP surface is frozen at the tools in `docs/05-spec.md` §4. Baselines change only through the human `accept` command (D3, D11).
- Anything about real `maestro`/`simctl` behaviour is unverified until spike S1 (`docs/04-spike-s1-a11y-capture.md`); record verified facts there.
