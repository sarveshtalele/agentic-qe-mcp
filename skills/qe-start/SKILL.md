---
name: qe-start
description: "Initialize autonomous Agentic QE intake with explicit scope, boundary rules, and target framework setup. Use when the user runs the qe-start skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-start."
argument-hint: "<app-name> [--source <path>] [--mode greenfield|brownfield|auto] [--scope full-stack|api|ui|unit] [--frameworks playwright|vitest|pytest|junit|nunit|xunit|mstest]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-start
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; names the output folder `qe-output/<app-name>/`). Flags: `--source` (default: current working directory), `--mode` (default `auto`: brownfield if the source already has code or tests, otherwise greenfield), `--scope` (default `full-stack`), `--frameworks` (default: inferred during intake and confirmed at Gate 0). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Prompts for or validates:
   - **Target Repository:** local path (from `--source`) or clone URL.
   - **Mode:** `greenfield` (no usable suite; build tests from scratch), `brownfield` (extend the existing suite), or `auto` (detect).
   - **Testing Scope:** `full-stack` (default), `api`, `ui`, or `unit`.
   - **Primary Test Frameworks:** e.g. Playwright TS, Vitest, PyTest, JUnit 5, NUnit/xUnit/MSTest (.NET).
   - **Boundary Isolation Rules:** Non-test source files marked read-only.
2. Shows the intake summary (detected mode, scope, frameworks, boundary rules) and every path it would create, then asks the person to approve Gate 0 in the server's form. It creates nothing, and never `.qe/`, before that.
3. When the plugin's hook records that message it creates `.qe/` (`run.json` and the hash-chained ledger) itself; from then on the hooks guard the run: they ask before every new file and stamp metadata on documents.
4. After the hook confirms Gate 0, generates `00-intake/scope.md` and `00-intake/manifest.json` under `qe-output/<app-name>/` (with the user's yes for those paths).

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This skill ends at Gate 0 (Intake). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/00-intake/scope.md`, `qe-output/<app-name>/00-intake/manifest.json`. The `.qe/` folder is created only by the plugin hook.

Suggests next command:
```bash
the qe-discover skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>
```
