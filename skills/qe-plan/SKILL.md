---
name: qe-plan
description: "Formulate a risk-weighted test strategy across Unit, Integration, API, and UI/E2E levels without cross-level duplication. Use when the user runs the qe-plan skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-plan."
argument-hint: "<app-name> [--risk-priority P0|P1|P2]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-plan
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flag: `--risk-priority P0|P1|P2` (default: all priorities). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates `planning-tests` skill and invokes `principal-test-architect`.
2. Evaluates approved requirements against risk dimensions (business impact, change volatility, blast radius).
3. Allocates scenarios to the lowest test level that can prove the behavior:
   - **Unit:** Pure logic, calculations, data transformations, parsing.
   - **Integration / API:** HTTP routes, persistence, state transitions, external contracts.
   - **UI / E2E:** Critical user journeys, DOM interaction, client authentication.
4. Every plan allocates Unit, Integration and E2E cases; a level may be skipped only with a written reason in the plan (e.g. "no UI").
5. Invokes `confidence-reviewer` to independently score control coverage, level fit, and scenario derivability.
6. Generates `qe-output/<app-name>/03-plan/strategy.md` and `qe-output/<app-name>/03-plan/plan.json`. `plan.json` **lists every scenario**, never only a count: `"scenarios": [{ "id": "SC-<AREA>-001", "area": "<area>", "level": "Unit|Integration|E2E", "priority": "P0", "requirementIds": ["REQ-…"], "title": "…" }]`, plus `"totalScenarios"` equal to the list's length and `"skippedLevels": [{ "level": "E2E", "reason": "…" }]` for any level left out. Every P0 and P1 requirement is in at least one scenario's `requirementIds`. The next phases are checked against this list, scenario by scenario.
7. Runs the Gate 2 check (the workflow's gate-2 step, or skill_run skill qe-panel action qe_gate_check) and shows its output. While it prints FAIL, fix the plan; do not ask for approval.
8. Enforces **Gate 2 (Plan)**: the user reviews the test area distribution and approves Gate 2 in the server's form (the workflow's gate step, or qe_gate_approve).

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This skill ends at Gate 2 (Plan). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/03-plan/strategy.md`, `qe-output/<app-name>/03-plan/plan.json`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-design skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
