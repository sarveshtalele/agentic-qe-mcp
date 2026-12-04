---
name: qe-discover
description: "Perform deep repository intelligence, stack detection, AST parsing, and test inventory analysis. Use when the user runs the qe-discover skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-discover."
argument-hint: "<app-name> [--source <path>] [--mode greenfield|brownfield|auto]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-discover
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flags: `--source <path>` (default: current working directory), `--mode greenfield|brownfield|auto` (default `auto`, as set at intake). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates the `analyzing-repositories` skill and invokes `repo-intelligence-analyst`.
2. Inspects codebase directory tree, package manifests (`package.json`, `pyproject.toml`, `pom.xml`), Dockerfiles, and CI workflows.
3. Detects:
   - Primary languages, frameworks, runtime versions.
   - Application architecture (monolith, microservices, SPA, API, CLI).
   - Existing test suites, frameworks, conventions, and coverage gaps.
   - Entrypoints, public interfaces, and API routes.
4. In `greenfield` mode (no source code yet), skips scanning and records the intended stack; in `brownfield` mode, inventories the existing suite and records its test count as the regression baseline.
5. Generates `01-discovery/architecture.json` and updates `qe-output/<app-name>/01-discovery/summary.md`.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This command has no gate.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/01-discovery/architecture.json`, `qe-output/<app-name>/01-discovery/summary.md`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>   # brownfield
the qe-stories skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>        # greenfield
```
