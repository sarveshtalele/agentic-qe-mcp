---
name: analyzing-repositories
description: Analyzes repository structures, detects programming languages, frameworks, package managers, and existing test inventory. Use when assessing a new codebase or preparing for test generation.
compatibility: Requires Node.js 22.18+ (runs TypeScript natively)
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
allowed-tools: Read Glob Grep Bash(git ls-files:*) Bash(git log:*) Bash(node ${CLAUDE_SKILL_DIR}/scripts/scan-repo.mjs *)
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files run with node, and the qe_* tools replace the plugin's slash commands. -->

# Analyzing Repositories

Inspects a target repository codebase to produce a deterministic architecture manifest and stack profile.

## When to use
Activate this skill at the beginning of any test engineering engagement, or when running `the qe_discover tool` or `the qe_start tool`.

## Workflow
1. **Tree Scanning:** Enumerate all files, excluding `node_modules`, `.git`, `dist`, `build`, and `.venv`.
2. **Manifest Parsing:** Read `package.json`, `pyproject.toml`, `pom.xml`, `go.mod`, `Cargo.toml`.
3. **Signal Detection:** Match tokens against [references/STACK_SIGNALS.md](references/STACK_SIGNALS.md).
4. **Test Inventory:** Identify existing test suites, file naming patterns (`*.test.ts`, `test_*.py`), and runner scripts.
5. **Output Generation:** Emit `01-discovery/architecture.json` in the target documentation folder.

## Mode detection
`--mode auto` detects; an explicit `greenfield` or `brownfield` wins.
- **Brownfield:** source files or tests exist. Record the existing test count as the regression baseline. Run nothing.
- **Greenfield:** no source code yet. Skip scanning. Record the intended stack from the user's stated stack, or ask. Next step is `the qe_stories_save tool`.

## Scripts
Run `node "${CLAUDE_SKILL_DIR}/scripts/scan-repo.mjs" <repo-dir>`. Prints JSON to stdout (languages, frameworks, test runners, manifests, source/test file counts, detected `mode`); writes nothing.

## Edge Cases
- **Monorepos:** Detect workspace roots (`pnpm-workspace.yaml`, lerna, cargo workspaces) and shard analysis per package.
- **Minified Files:** Flag minified bundles and request unminified source code.
In Codex, paths are relative to this skill's folder.
