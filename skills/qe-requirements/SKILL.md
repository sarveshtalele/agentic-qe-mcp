---
name: qe-requirements
description: "Reverse-engineer observable testable requirements, API contracts, and user roles with verifiable source evidence quotes. Use when the user runs the qe-requirements skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-requirements."
argument-hint: "<app-name> [--specs <path>]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-requirements
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flag: `--specs <path>` (default: none; requirements come from code, routes, and README only). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
0. Mode note: brownfield extracts from code with `file:line` evidence; greenfield extracts from the approved `qe-output/<app-name>/02-requirements/user_stories.md`, citing story ID + acceptance criterion text as evidence.
1. Activates the `extracting-requirements` skill and invokes `requirements-analyst`.
2. Analyzes discovered routes, business logic files, controllers, and documentation (plus `--specs` if given).
3. Extracts testable requirements with:
   - **Observable Behavior:** Verifiable statements without speculative claims.
   - **Actors:** System, admin, authenticated customer, anonymous visitor, CLI user.
   - **Tiers:** Product-level (README/docs promises) vs Component-level (function contracts).
   - **Evidence Quotes:** Mandatory verbatim source code quote with `file:line` reference.
4. Generates `qe-output/<app-name>/02-requirements/requirements.json` and `qe-output/<app-name>/02-requirements/requirements.md`.
5. Runs the Gate 1 check (the workflow's gate-1 step, or skill_run skill qe-panel action qe_gate_check) and shows its output. Every requirement needs an `id`, a `priority` (P0 to P3) and source evidence. While it prints FAIL, fix the gaps and do not ask for approval: the plugin refuses to record the gate.
6. Enforces **Gate 1 (Requirements)**: displays the extracted requirements (greenfield: together with the stories) and waits for the person's Gate 1 approval in the server's form before planning.

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This skill ends at Gate 1 (Requirements). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/02-requirements/requirements.json`, `qe-output/<app-name>/02-requirements/requirements.md`. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-plan skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
