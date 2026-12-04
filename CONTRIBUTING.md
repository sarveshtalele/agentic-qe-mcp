<!--
  doc: agentic-qe-mcp contributing guide
  created_at: 2026-12-04 IST
  created_by: Claude (agentic-qe repository session)
-->
# Contributing

## Set up

```bash
git clone https://github.com/sarveshtalele/agentic-qe-mcp.git
```

```bash
cd agentic-qe-mcp && npm ci
```

```bash
npx playwright install chromium
```

## Work

1. Change the specification first: [specs/SPEC.md](specs/SPEC.md). Each requirement has an id (`SPEC-NNN`).
2. Change the code under `src/` and the tests that name the spec id under `test/`.
3. Run the checks:
   ```bash
   npm test
   ```
   ```bash
   npm run test:e2e
   ```
4. Commit `build/` together with the source change. `npx github:...` runs the committed build, and CI fails when it does not match (`npm run check:build`).
5. If you changed a tool, an action or a skill, run `npm run docs` to regenerate [docs/tools.md](docs/tools.md).

The `workflow-engine` branch is kept independent of `main` and is never merged into it. A pull request from it into `main` fails the `no-merge-workflow-engine` check ([.github/workflows/no-merge.yml](.github/workflows/no-merge.yml)), which the `main: no merge from workflow-engine` ruleset requires. Repository admins can bypass rulesets, so the block stops accidental merges, not deliberate ones.

Skills come from the agentic-qe plugin. Change them there, then run `npm run skills` with `PLUGIN_DIR` pointing at a plugin checkout.

## Style

- TypeScript run by Node 22 with type stripping: no enums, no namespaces, `.ts` import suffixes.
- stdout belongs to the MCP protocol: log to stderr only.
- Every path stays inside the repository root; every write that touches the user's repository asks the person first.
- Docs and messages in plain, short sentences.

## Release

Bump the version in `package.json` and `src/engine/workspace.ts`, add a [CHANGELOG.md](CHANGELOG.md) entry, and push a `v<version>` tag. The release workflow runs the tests and publishes the release with `agentic-qe.mcpb` attached.
