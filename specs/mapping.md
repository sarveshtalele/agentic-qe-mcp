<!--
  doc: agentic-qe plugin -> agentic-qe-mcp mapping table (specs/mapping.json holds the same data)
  created_at: 2026-12-03 22:00 IST
  created_by: Claude (agentic-qe repository session)
-->
# Plugin to MCP mapping

## Commands

| Plugin command | MCP | Gate it ends at | Writes (JSON and MD each) | Spec |
|---|---|---|---|---|
| `/qe-start` | tool `qe_start`, prompt `qe-start` | 0 | `00-intake/scope`, `00-intake/manifest` | SPEC-020, 022 |
| `/qe-discover` | tool `qe_discover`, prompt `qe-discover` | none | `01-discovery/architecture` | SPEC-012 |
| `/qe-stories` | tool `qe_stories_save`, prompt `qe-stories` | none (covered by 1) | `02-requirements/user_stories`, plus `test_cases.csv` and `jira_import.csv` | SPEC-041 |
| `/qe-requirements` | tool `qe_requirements_save`, prompt `qe-requirements` | 1 | `02-requirements/requirements` | SPEC-030, 040 |
| `/qe-plan` | tool `qe_plan_save`, prompt `qe-plan` | 2 | `03-plan/plan` | SPEC-031 |
| `/qe-design` | tool `qe_design_save`, prompt `qe-design` | 3 | `04-design/test_cases` | SPEC-032 |
| `/qe-data` | tool `qe_data_save`, prompt `qe-data` | none (covered by 3) | `04-design/fixtures` | SPEC-014 |
| `/qe-generate` | tool `qe_tests_save`, prompt `qe-generate` | 4 | `05-generation/manifest` and the test files | SPEC-033, 042 |
| `/qe-execute` | tool `qe_tests_execute`, prompt `qe-execute` | none | `06-execution/summary` | SPEC-044 |
| `/qe-heal` | tool `qe_heal_save` (fixes go through `qe_tests_save` with mode `heal`), prompt `qe-heal` | none | `07-healing/audit_log` | SPEC-043 |
| `/qe-trace` | tool `qe_trace`, prompt `qe-trace` | none | `08-traceability/matrix` | SPEC-034 |
| `/qe-sync` | tool `qe_sync`, prompt `qe-sync` | none | `05-generation/manifest`, `sync-report` | SPEC-033 |
| `/qe-sign` | tool `qe_sign`, prompt `qe-sign` | 5 | `09-release/signoff` | SPEC-045 |
| `/qe-doctor` | tool `qe_doctor` | none | none (read-only) | SPEC-060 |
| `/qe-panel`, dashboard | skill `qe-panel` (actions `qe_status`, `qe_gate_check`, `qe_gate_approve`), tool `qe_dashboard`, tool `workflow_status`, resource `qe://{app}/coverage-map` | none | `status` | SPEC-053, 054, 073 |

## Hooks and guardrails

| Plugin mechanism | MCP equivalent | Spec |
|---|---|---|
| `approval-hook`: the user types `approve gate N for <app>` | `qe_gate_approve` asks the person through an elicitation form; no argument can approve | SPEC-021, 022 |
| `memory-logger`: hash-chained ledger | `qe-output/<app>/ledger.jsonl`, verified by `qe_status` | SPEC-023 |
| `fingerprint`: an edit after approval reopens the gate | fingerprint stored with each approval; status shows `CHANGED` | SPEC-024 |
| `phase-lease`: write window per phase | each save tool needs the previous gate approved | SPEC-025 |
| `guard-write`: inside the project; hook-owned files | realpath containment; coverage and review records written only by the server | SPEC-011 |
| `guard-bash`: allowed commands | runner allowlist, `spawn` without a shell, consent elicitation showing the command | SPEC-044 |
| `review-capture`: reviewer output recorded on SubagentStop | `qe_review_save`, checked against the plugin rubric (provenance limit noted in SPEC section 3) | SPEC-035 |
| `coverage.checkGate`, `check-gate.ts` | `qe_gate_check` with the ported rules | SPEC-030 to 034 |
| `stamp-metadata` | `_meta` on every JSON, a comment header on every MD | SPEC-012 |
| `findSecret` | secret scan on every saved document | SPEC-014 |

## Agents and skills

| Plugin | MCP | Spec |
|---|---|---|
| 9 agents (`confidence-reviewer`, `coverage-auditor`, `defect-diagnostician`, `principal-test-architect`, `qa-execution-engineer`, `repo-intelligence-analyst`, `requirements-analyst`, `test-automation-engineer`, `test-design-architect`) | prompt `agent-<name>` | SPEC-050 |
| 11 knowledge skills with `references/` | SDK skills extension (`loadSkills`) and `skill://` resources | SPEC-052 |

## Reused code

| Plugin file | Server file | How |
|---|---|---|
| `hooks/src/layout.ts` | `src/vendor/layout.ts` | copied unchanged |
| `hooks/src/inventory.ts` | `src/vendor/inventory.ts` | copied unchanged |
| `hooks/src/confidence.ts` | `src/vendor/confidence.ts` | copied; `isInside` comes from `src/vendor/util.ts` |
| `skills/executing-tests/scripts/parse-junit.ts` | `src/vendor/parse-junit.ts` | copied unchanged |
| `skills/analyzing-repositories/scripts/scan-repo.ts` | `src/vendor/scan-repo.ts` | copied; `isMain` comes from `src/vendor/util.ts` |
| `hooks/src/coverage.ts` `checkGate` | `src/engine/coverage.ts` | rules ported to the `qe-output/` layout |
