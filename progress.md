<!--
  doc: agentic-qe-mcp build log
  created_at: 2026-12-03 22:40 IST
  created_by: Claude (agentic-qe repository session)
-->
# Progress

| Time (IST, 2026-12-03) | Step | Result |
|---|---|---|
| 21:30 | User asked for an MCP server that replicates the agentic-qe plugin, spec-driven, every output as JSON and Markdown. Choices: client AI does the AI work, full lifecycle, TypeScript over stdio, outputs in `qe-output/` | MCP 2026-07-28 docs, TypeScript SDK v2 and Claude Code MCP docs read through Firecrawl (Context7 was not connected) |
| 21:55 | `specs/SPEC.md` (decisions D1-D7, SPEC-001..060) and `specs/mapping.json`/`.md` (each plugin command, hook, agent and skill mapped to a tool, prompt or mechanism) | Spec reviewed against the plugin's layout, gate checks and rubric |
| 22:00 | Plugin code reused in `src/vendor/` (layout, confidence rubric, inventory, JUnit/TRX parser, repo scan); assets copied (9 agents, 14 commands, 11 skills) | Only imports changed |
| 22:10 | Engine (workspace, state and ledger, coverage, gates), 18 tools, 23 prompts, resources, skills, stdio entry | `tsc` clean |
| 22:12 | `test/lifecycle.test.mjs`: real stdio client with an elicitation handler, Gate 0 to Gate 5 | 14/14 pass. Fixed: expected-result minimum length; nested `node --test` turned the runner's reporters off (`NODE_TEST_CONTEXT` now removed from the child's environment) |
| 22:13 | Legacy 2025 `initialize` handshake over raw stdio | 18 tools listed, `qe_doctor` answers |
| 22:14 | Full lifecycle on a snapshot of the agentic-qe plugin (`.e2e/agentic-qe`): 3 requirements on `hooks/src/confidence.ts`, 3 scenarios, 4 cases, 1 generated test file, reviews, run, trace, sign-off | All 6 gates approved, 4/4 tests pass, 3/3 requirements verified, ledger intact, 46 documents each with a JSON and Markdown pair |
| 22:30 | User asked for a Playwright-tested dashboard, a progress JSONL per run placed by install scope, MCP rules and guardrails, a real run on pr-review-plugin, diagrams and a professional README. Choices: live local HTTP dashboard, scope via `AGENTIC_QE_MCP_SCOPE`, the user answers the forms in Claude Code, all three guardrail groups | |
| 22:35 | Per-run progress log (SPEC-026), run limits (SPEC-062) and a per-call audit (SPEC-063) in `guarded`; `run_id` in `run.json` | 17/17 tests pass, including the log location for each scope |
| 22:38 | `qe_dashboard` and `agentic-qe-mcp dashboard`: 127.0.0.1, Host check, key cookie, GET only, CSP, SSE refresh | Playwright 4/4: refusals, gates and documents shown, live update on approval, CHANGED after an edit, tampered ledger shown as broken. The sandbox blocks local ports, so this suite ran outside it |
| 22:40 | `docs/architecture.md` (7 Mermaid diagrams), `docs/security.md`, generated `docs/tools.md`, README with Claude Code (local, project, user, settings.json), Codex and VS Code setup | Codex and Claude Code options checked against their docs through Firecrawl |
