---
name: qe-data
description: "Generate deterministic synthetic test fixtures, schema mocks, and boundary edge datasets. Use when the user runs the qe-data skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-data."
argument-hint: "<app-name> [--format json|yaml|sql]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-data
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flag: `--format json|yaml|sql` (default `json`). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates `generating-test-data` skill.
2. Reads schemas, types, interfaces, and database migrations from target codebase.
3. Generates realistic, valid, invalid, and boundary test datasets.
4. Masks sensitive data patterns (PII, credentials, bearer tokens).
5. Emits `qe-output/<app-name>/04-design/fixtures.json`.
6. Prepares deterministic fixtures for the test generation phase.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This command has no gate.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/04-design/fixtures.json`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-generate skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
