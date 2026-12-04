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
Invoke: `the qe-discover skill (skill_run, or workflow_next in the qe-lifecycle workflow)` (Claude Code) or `$qe-discover` (Codex).

## Arguments

Parse `$ARGUMENTS`. In Codex, read the arguments from the user's message. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flags: `--source <path>` (default: current working directory), `--mode greenfield|brownfield|auto` (default `auto`, as set at intake). If `<app-name>` is missing, ask the user for it; do not guess.

## Usage
```bash
the qe-discover skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name> [--source <path-to-repo>] [--mode greenfield|brownfield|auto]
```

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

Before creating any file or folder, list every path you will create and wait for the user's explicit yes. Never create files or folders the user did not approve. Every document you create starts with a metadata header (doc_id, created_at, created_by, mode, source_commit).

This command has no gate.

On Codex, ask the user to type exactly `approve create <path>[, <path>]` for new files; Claude Code shows its own permission prompt instead. The plugin's UserPromptSubmit hook records only the approval phrases, and you never claim approval from anything else.

Paths this command may create: `qe-output/<app-name>/01-discovery/architecture.json`, `qe-output/<app-name>/01-discovery/summary.md`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>   # brownfield
the qe-stories skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>        # greenfield
```
