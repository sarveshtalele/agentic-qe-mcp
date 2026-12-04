---
name: qe-execute
description: "Execute generated and repository test suites in isolated runner environments, capturing structured logs and evidence. Use when the user runs the qe-execute skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-execute."
argument-hint: "<app-name> [--suite unit|api|e2e|all] [--headless]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-execute
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flags: `--suite unit|api|e2e|all` (default `all`), `--headless` (default: the runner's own default). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates `executing-tests` skill and invokes `qa-execution-engineer`.
2. Inspects runner adapter registry (Playwright CLI, Vitest, PyTest, Maven Surefire, Gradle, dotnet test).
3. Executes test command in an isolated environment (venv / container / sandbox).
4. Streams live output to terminal / console, recording stdout, stderr, run duration, exit code.
5. Emits `qe-output/<app-name>/06-execution/summary.json` and the JUnit XML report(s) in `results/*.xml` at the project root, plus `results/playwright.json`, `playwright-report/` (Playwright HTML report), `test-results/` (screenshots/traces) `qe-output/<app-name>/06-execution/evidence/e2e/` (every UI screenshot, copied from the Playwright report by the collect-evidence script (skill_run skill executing-tests script collect-evidence); required) and `qe-output/<app-name>/06-execution/evidence/mcp/` (MCP screenshots and snapshots).
6. Calculates pass/fail/skip counts. If tests fail, automatically flags them for `the qe-heal skill (skill_run, or workflow_next in the qe-lifecycle workflow)`.
7. Runs every designed case: results are matched to cases by the `CASE_ID` in the test name (`tc_app_001_…`). Run the Gate 5 check (the workflow's gate-5 step, or skill_run skill qe-panel action qe_gate_check) and run whatever it lists as having no result.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This command has no gate.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/06-execution/summary.json`, `results/*.xml`, `results/playwright.json`, `playwright-report/`, `test-results/`, `qe-output/<app-name>/06-execution/evidence/e2e/`, `qe-output/<app-name>/06-execution/evidence/mcp/`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-heal skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>      # brownfield, or greenfield after the app exists: if any test failed
the qe-trace skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>     # if all tests passed
the qe-execute skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>   # greenfield RED baseline (app not built yet): build the app, then run again
```
In greenfield mode, failures on the first run before the app exists are the expected RED baseline. Do not send them to the qe-heal skill (skill_run, or workflow_next in the qe-lifecycle workflow); tests are the specification and must not be changed to pass.
