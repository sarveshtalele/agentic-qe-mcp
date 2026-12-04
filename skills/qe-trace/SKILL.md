---
name: qe-trace
description: "Build the requirements-to-tests-to-results traceability matrix and flag unmapped P0/P1 requirements and orphan tests. Use when the user runs the qe-trace skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-trace."
argument-hint: "<app-name>"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-trace
Invoke: `the qe-trace skill (skill_run, or workflow_next in the qe-lifecycle workflow)` (Claude Code) or `$qe-trace` (Codex).

## Arguments

Parse `$ARGUMENTS`. In Codex, read the arguments from the user's message. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). No flags. If `<app-name>` is missing, ask the user for it; do not guess.

## Usage
```bash
the qe-trace skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```

## What it does
1. Activates the `tracing-coverage` skill.
2. Reads `qe-output/<app-name>/02-requirements/requirements.json` (or `02-requirements/user_stories.md` in greenfield), `qe-output/<app-name>/04-design/test_cases.json`, and the JUnit XML in `results/`.
3. Maps each requirement to its test cases (by `// CASE_ID:` markers) and each test case to its executed result.
4. Flags unmapped P0/P1 requirements, orphan tests with no requirement, and failing tests.
5. Writes `qe-output/<app-name>/08-traceability/matrix.json`.
6. Traceability check (not an approval gate): every P0/P1 requirement maps to at least one executed test. If it fails, lists the unmapped requirements and stops.

## Consent

Before creating any file or folder, list every path you will create and wait for the user's explicit yes. Never create files or folders the user did not approve. Every document you create starts with a metadata header (doc_id, created_at, created_by, mode, source_commit).

This command has no gate.

On Codex, ask the user to type exactly `approve create <path>[, <path>]` for new files; Claude Code shows its own permission prompt instead. The plugin's UserPromptSubmit hook records only the approval phrases, and you never claim approval from anything else.

Paths this command may create: `qe-output/<app-name>/08-traceability/matrix.json`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-sign skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
