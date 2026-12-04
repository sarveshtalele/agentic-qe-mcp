---
name: qe-stories
description: "Author BA-style user stories with Given/When/Then acceptance criteria and a positive/negative/exception test case table, exportable to CSV and Jira import format. Use when the user runs the qe-stories skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-stories."
argument-hint: "<app-name> [--from <prd-or-notes-path>]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-stories
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flag: `--from <prd-or-notes-path>` (default: none; ask the user to describe the application). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates the `authoring-user-stories` skill. Chain: in greenfield, `the qe-start skill (skill_run, or workflow_next in the qe-lifecycle workflow)` -> `the qe-discover skill (skill_run, or workflow_next in the qe-lifecycle workflow)` -> `the qe-stories skill (skill_run, or workflow_next in the qe-lifecycle workflow)` -> `the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow)`; in brownfield it is optional.
2. Writes stories as `**US-<APP>-NNN**: As a <user/role>, I want to <functionality/action> so that <business benefit/value>.` with Given/When/Then acceptance criteria and a P1-P3 priority.
3. Builds the test case table (TC ID | User Story ID | Scenario | Type | Precondition | Test Data | Steps | Expected Result | Priority | Automation Candidate | Remarks). Every story gets at least 1 Positive, 2 Negative, 1 Exception case.
4. Runs the export-cases script (skill_run skill authoring-user-stories script export-cases) to validate the cases and write the Markdown, CSV and Jira import files.
5. Jira: import `02-requirements/jira_import.csv` into Jira manually.
6. Displays the stories and the user's review comes before `the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow)`; Gate 1 (Requirements) is approved once, there.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This command has no gate. Gate 1 (Requirements) is approved once, after `the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow)`, and covers the stories too.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/02-requirements/user_stories.md`, `qe-output/<app-name>/02-requirements/test_cases.csv`, `qe-output/<app-name>/02-requirements/jira_import.csv`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
