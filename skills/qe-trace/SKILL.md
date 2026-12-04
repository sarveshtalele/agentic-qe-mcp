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
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). No flags. If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates the `tracing-coverage` skill.
2. Reads `qe-output/<app-name>/02-requirements/requirements.json` (or `02-requirements/user_stories.md` in greenfield), `qe-output/<app-name>/04-design/test_cases.json`, and the JUnit XML in `results/`.
3. Maps each requirement to its test cases (by `// CASE_ID:` markers) and each test case to its executed result.
4. Flags unmapped P0/P1 requirements, orphan tests with no requirement, and failing tests.
5. Writes `qe-output/<app-name>/08-traceability/matrix.json`.
6. Traceability check (not an approval gate): every P0/P1 requirement maps to at least one executed test. If it fails, lists the unmapped requirements and stops.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This command has no gate.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/08-traceability/matrix.json`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-sign skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
