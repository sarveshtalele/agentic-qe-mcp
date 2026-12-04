---
name: qe-design
description: "Design structured test cases with positive, negative, exception, and boundary value scenarios using 4 deterministic test oracles. Use when the user runs the qe-design skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-design."
argument-hint: "<app-name> [--technique ep|bva|state|decision]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# qe-design
## Arguments

The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. Positional `<app-name>` (required; selects `qe-output/<app-name>/`). Flag: `--technique ep|bva|state|decision` (default: all four techniques). If `<app-name>` is missing, ask the user for it; do not guess.

## What it does
1. Activates `designing-test-cases` skill and invokes `test-design-architect`.
2. Applies ISTQB techniques: Equivalence Partitioning, Boundary Value Analysis, State Transition, Combinatorial testing.
3. For every user story and requirement, designs:
   - At least 1 Positive test case.
   - 2 to 3 Negative test cases.
   - 1 Exception / error handling test case.
   - Boundary value test cases (min, max, nominal, just-below, just-above).
4. Tags each case with a `level` (Unit, Integration or E2E) in the JSON; a level may be skipped only with a written reason in the plan (e.g. "no UI").
5. Assigns deterministic oracles (`specified`, `derived`, `metamorphic`, `golden`).
6. Generates `qe-output/<app-name>/04-design/test_cases.json` and `qe-output/<app-name>/04-design/test_cases.md`. **Every plan scenario gets at least one case**, in every area and at every level the plan allocates (a plan of 109 scenarios is not designed with 26 cases). Each case names what it covers: `"planScenarioIds": ["SC-<AREA>-001"]`. Work area by area when there are many; the hand-off the plugin puts in your context lists the scenarios still without a case.
7. Invokes `confidence-reviewer` on **every case** (once per area when there are many). Its final answer is recorded by the plugin as `04-design/confidence.json`; **never write or edit that file yourself**: the write guard refuses it and the gate refuses a file written any other way. Run the check-confidence script (skill_run skill designing-test-cases script check-confidence), fix REVISE and REJECT cases, and call the reviewer again for them.
8. Invokes `coverage-auditor` with `kind: design` on every case: it checks that each case really covers the scenario it names. Its answer is recorded as `04-design/audit.json`. Fix every PARTIAL or MISSES case and audit it again.
9. Runs the Gate 3 check (the workflow's gate-3 step, or skill_run skill qe-panel action qe_gate_check) and shows its output. While it prints FAIL, do the missing work; do not ask for approval.
10. Enforces **Gate 3 (Design)**: shows each case's confidence and any remaining REVISE or REJECT case with its reason and fix; the user reviews the cases and approves Gate 3 in the server's form (the workflow's gate step, or qe_gate_approve).

## Consent

Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).

This skill ends at Gate 3 (Design). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.

The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.

Paths this command may create: `qe-output/<app-name>/04-design/test_cases.json`, `qe-output/<app-name>/04-design/test_cases.md`. The plugin writes `04-design/confidence.json`, `04-design/audit.json`, `coverage-map.md`, `handoff.md` and the gate report; never write those. Ledger entry appended to `.qe/ledger.jsonl`.

Suggests next command:
```bash
the qe-data skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>       # if cases need generated fixtures or schema mocks
the qe-generate skill (skill_run, or workflow_next in the qe-lifecycle workflow) <app-name>   # if every case already carries concrete test data
```
