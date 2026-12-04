---
name: tracing-coverage
description: Computes requirements-to-test traceability, surfaces unmapped critical requirements and orphan tests, and reports executed results per case. Use when auditing test coverage or checking the traceability gate.
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# Tracing Coverage

Builds an end-to-end Traceability Matrix mapping Requirements -> Test Cases -> Executable Files -> Test Results.

## When to use
Activate during test planning review, prior to release dashboard generation, or when auditing QE coverage.

## Verification Gate
- **100% Critical Requirements Mapping:** Every P0 and P1 requirement MUST link to at least 1 verified test case.
- **Orphan Test Detection:** Flags test cases that do not map to an approved requirement ID.

## Scripts
Run `node "${CLAUDE_SKILL_DIR}/scripts/build-matrix.mjs" <requirements.json> <cases.json> <results.json>`. Prints the traceability matrix as JSON to stdout (entries with per-case results, coverage percent, uncovered count, orphan cases); writes nothing.
Run `workflow_next (gate check)` before asking for a gate approval. It rebuilds `qe-output/<app>/coverage-map.md` (requirement, plan scenario, designed case, test file, result) and prints what that gate still needs; exit 1 while anything is missing. The approval hook runs the same check and refuses the gate until it passes, or until the user types `approve gate N with gaps: <reason>`.
In Codex, paths are relative to this skill's folder.
