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

| Time (IST, 2026-12-04) | Step | Result |
|---|---|---|
| 00:30 | User asked why skills had no scripts, for full dashboard parity with the plugin (edit and save), npx install without a clone, per-tool approve or block in Claude Desktop, Claude Code, Codex and Antigravity, and a production-level repository | Choices: npx from GitHub, ship skill scripts as bundled `.mjs`, all four clients, full dashboard parity |
| 01:10 | `scripts/sync-skills.mjs` bundles the 15 skill scripts with esbuild, copies references, evals and assets, rewrites SKILL.md for the server | check-confidence and scan-repo run on real data; a missing `assets/` copy found and fixed |
| 01:40 | Dashboard ported from the plugin (`src/dashboard.ts`, `src/vendor/dashboard-ui.ts`, `trace.ts`): every view, edit and save with token, base SHA and secret check, ZIP, SSE; plugin overview bug fixed in both | Playwright capture of all views compared with the plugin; 6/6 e2e tests |
| 02:00 | `build/` committed, `prepare` removed, `check:build`; `.mcpb` for Claude Desktop (`pack:mcpb`), release workflow | Packed tarball installs and lists 19 tools; `.mcpb` lists 19 tools |
| 02:20 | README rewritten (npx, private-repo access, five clients with per-tool approval), CHANGELOG, SPEC-065/066, `.nvmrc`, `.editorconfig` | 20/20 unit tests, 6/6 Playwright |
| 10:20 | README: quick start, an 11-step guide from setup to sign-off, and 7 dashboard screenshots from the pr-review-plugin run. Fixed on the way: the editor preview printed the metadata comment; phase cards showed a `summary.md` slot this server never writes and hid the files it does write (`architecture.md`, `strategy.md`, `scope.json`) | 20/20 unit, 6/6 Playwright |
| 10:40 | CI fixes: the user-scope progress test compared a Windows path with a `/` regex; artifact uploads no longer fail the job when the account quota is full (7-day retention); actions moved to v5 (Node 24). The v0.2.0 release itself published with the `.mcpb` | 20/20 unit locally |
| 11:00 | Windows report: `npx -y github:...` "stuck" after `running on stdio`. Not a hang: a stdio server waits for a client on stdin. Run in a terminal it now prints help and exits; `--version`, `--help`, Node 22 check. README reorganised (badges, features, quick start, per-OS prerequisites, access check, troubleshooting), CONTRIBUTING, SECURITY; version 0.2.1 | 21/21 unit, 6/6 Playwright |
| 14:00 | User asked to run skills as a deterministic workflow, each skill also usable on its own, with skills and hooks they can add; MCP server only, layout mirrors the plugin, existing assets reused. Branch `workflow-engine` | Plan approved after architecture, structure and workflow diagrams |
| 16:30 | `skills/` (26: 15 command + 11 capability, `skill.json` each), `agents/`, `hooks/` (no-secrets, ledger), `workflows/qe-lifecycle.json` (17 steps). Engine: action registry from the existing tool code, skill/hook/workflow loaders, script runner. 8 tools replace 19 | 30/30 unit tests (8 new: extra-folder onboarding, script consent and containment, hook deny, workflow order), 6/6 Playwright (outside the sandbox: it blocks local ports) |
| 17:00 | Fixed the docs review findings: evidence needs file, line and quote; test edits reopen Gate 4; ledger in the sign-off integrity block; dashboard notes; SPEC ids. Docs: SPEC-070..074, README, architecture, security, CHANGELOG 0.3.0 | |
| 12:45 | Tested the branch on a copy of prr (unit scope): all 17 workflow steps and 6 gates, 6/6 new tests, 67/67 suite, Playwright sweep of 14 views and 36 documents. Fixed the 7 gaps it found: empty Results, wrong next step after a clean run, stale reviews counted, README verdict claim, double next hints, plugin wording in skill texts, Activity labels | 32/32 unit, 6/6 Playwright, prr sweep without errors |
| 13:10 | Pushed workflow-engine. User asked to keep it independent of main and to fix the missing Playwright HTML report. HTML reporter added to the Playwright runner (results/playwright-report/, named in the summary); no-merge check workflow plus GitHub ruleset 28729686 on main requiring it (admins can bypass) | 32/32 unit; Playwright HTML report verified written |
