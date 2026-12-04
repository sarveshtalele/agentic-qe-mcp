---
name: qe-generate
description: "Synthesize compilable, idiomatic test source code (Playwright TS, Vitest, PyTest, JUnit 5, NUnit/xUnit/MSTest) with 1:1 case traceability. Use when the user runs the qe-generate skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-generate."
argument-hint: "<app-name> [--target unit|api|ui|all] [--dry-run]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-generate
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flags: `--target unit|api|ui|all` (default `all`), `--dry-run` (default off; when on, stage files and show the diff without writing to the repository). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
0. Mode note: in greenfield mode, tests are written before the app (test-first) and are expected to fail until the app exists; executing them first records a RED baseline.
1. Activates `generating-test-code` skill and invokes `test-automation-engineer`.
2. Translates approved design cases into executable test source files in the target repository's native conventions.
3. Enforces strict generation rules:
   - Exactly 1 test declaration per file for 100% granular traceability.
   - Exact canonical marker comment injected: `// CASE_ID: <test-case-id>`.
   - Real assertions, fixtures, and mocks; strictly zero `pass`, `TODO`, or `assert True`.
   - No speculative or uninstalled imports; mocks external network/disk boundaries without mocking the unit under test.
   - **Every designed case gets a test.** The first line of each test file is `CASE_ID: <TC-id>[, <TC-id>…]` (in the language's comment syntax), with designed case ids only; a requirement id (`REQ-…`) is not a case id and fails the gate.
   - Test files go in the project's test folders (`tests/`, `e2e/`, …), never under `docs/`. Write them **before** Gate 4: the gate checks the files on disk. The guard asks the user before each new file.
4. Records `qe-output/<app-name>/05-generation/manifest.json` in exactly this shape: `{ "files": [{ "path": "tests/test_x.py", "caseIds": ["TC-…"], "level": "Unit" }] }`. Any other shape is reported as a gap.
5. Invokes `confidence-reviewer` with `kind: code` on **each test**: `compilable`, `assertion_integrity`, `import_safety` and `traceability_present`, out of 100. Its answer is recorded by the plugin as `05-generation/confidence.json`; never write it yourself. Then `coverage-auditor` with `kind: code` checks each test exercises its case (`05-generation/audit.json`).
6. Runs the Gate 4 check (the workflow's gate-4 step, or skill_run skill qe-panel action qe_gate_check) and shows its output. While it prints FAIL, do the missing work; do not ask for approval.
7. Enforces **Gate 4 (Generate)**: presents the test files and their case ids and waits for the person's Gate 4 approval in the server's form. Changing an approved test file afterwards reopens Gate 4.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This skill ends at Gate 4 (Generate). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/05-generation/manifest.json` (greenfield also `qe-output/<app-name>/05-generation/app_contract.md`), plus each generated test file in the target repository's test folders (listed in the manifest). The plugin writes `05-generation/confidence.json`, `05-generation/audit.json`, the coverage map and the gate report; never write those. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-execute skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
