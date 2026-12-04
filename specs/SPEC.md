<!--
  doc: agentic-qe-mcp specification (spec-driven development: the code and tests follow this file)
  created_at: 2026-12-03 21:55 IST
  created_by: Claude (agentic-qe repository session)
  sources: MCP 2026-07-28 docs (modelcontextprotocol.io/docs/2026-07-28), MCP TypeScript SDK v2 docs (ts.sdk.modelcontextprotocol.io/v2),
           Claude Code MCP docs (code.claude.com/docs/en/mcp), the agentic-qe plugin 1.6.0 (github.com/sarveshtalele/agentic-qe)
-->
# agentic-qe-mcp: specification

An MCP server that does what the agentic-qe Claude Code plugin does: run a test engineering lifecycle. The phases are intake, discovery, stories, requirements, plan, design, data, generation, execution, healing, traceability and sign-off. Six gates (0 to 5) each need a human approval.

Every requirement below has an id (`SPEC-NNN`). The tests in `test/` name the ids they prove.

## 1. Decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Who does the AI work (requirements, plans, cases, test code) | The **client's model** (Claude Code, Codex, VS Code). The server hands it instructions (prompts, skills), then checks, stores and gates what it writes back. | An MCP server has no model. Sampling is deprecated in 2026-07-28 (SEP-2577). No API key or cost on the server. |
| D2 | Scope | The full lifecycle: every `/qe-*` command, all 9 agents, the 11 knowledge skills | User's choice |
| D3 | Language, transport | TypeScript, official SDK `@modelcontextprotocol/server` 2.x, stdio via `serveStdio` | User's choice. `serveStdio` negotiates 2026-07-28 and falls back to the 2025-era `initialize`. |
| D4 | Output location | `qe-output/<app>/<NN-phase>/<doc>.json` **and** `<doc>.md` in the target repository | User's choice. It is apart from the plugin's `docs/qe/` and `.qe/`, so the two never clash. |
| D5 | Human approval | MCP **elicitation** (form mode) through `input_required` results | The plugin records gates only from the user's own typed message. Elicitation is the MCP way to reach the person, not the model. A model cannot answer an elicitation dialog. |
| D6 | Install | Claude Code `claude mcp add --scope local\|project\|user`. Precedence is local > project > user; entries are not merged. | Claude Code MCP docs, "MCP installation scopes" |
| D7 | Reuse | Plugin modules copied unchanged where they are pure logic: `layout`, `inventory`, `confidence`, `parse-junit`, `scan-repo`. The gate rules of `coverage.checkGate` are ported. | They are the plugin's tested rules. Copying them keeps both in step. |

## 2. Requirements

### Protocol and transport
- **SPEC-001** The server speaks MCP over stdio using `serveStdio`, with a factory that returns a fresh `McpServer` per call. It answers 2026-07-28 and 2025-era clients.
- **SPEC-002** Nothing is written to stdout except protocol messages. Logs go to stderr.
- **SPEC-003** Every tool declares a Zod `inputSchema` and an `outputSchema`, returns `structuredContent`, and sets `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`).
- **SPEC-004** Invalid arguments come back as `isError: true` results (the SDK does this). Rule failures also come back as `isError: true` results with the reasons, never as thrown protocol errors.

### Workspace and files
- **SPEC-010** The target root is the `root` argument if given, else `QE_ROOT`, else `CLAUDE_PROJECT_DIR` (Claude Code sets it for stdio servers), else the working directory.
- **SPEC-011** Every path a tool writes is resolved with `realpath` and must stay inside the root. A `..` segment or a symlink that leaves the root is refused.
- **SPEC-012** Every tool that produces a document writes **both** `<doc>.json` and `<doc>.md` under `qe-output/<app>/<NN-phase>/`. Each file carries a metadata header (`_meta` in JSON, a comment block in MD) with doc_id, created_at, created_by `agentic-qe-mcp <version>`, mode and source_commit.
- **SPEC-013** App names match `^[A-Za-z0-9._-]{1,64}$`.
- **SPEC-014** Saved documents are scanned for secrets (private keys, AWS keys, GitHub tokens, bearer tokens, password assignments) and refused when one is found.

### Gates, ledger and order
- **SPEC-020** There are six gates: 0 Intake, 1 Requirements, 2 Plan, 3 Design, 4 Generate, 5 Release sign-off.
- **SPEC-021** `qe_gate_approve` first runs the gate's coverage check. While the check fails it refuses, unless the call gives `withGaps` (a reason of at least 10 characters). The gaps are then recorded and repeated in the release report.
- **SPEC-022** Approval needs a human answer to an elicitation form (decision approve or reject, plus the approver's name). If the client cannot elicit, the call is refused and says why. No tool argument can approve a gate.
- **SPEC-023** Each gate decision is appended to `qe-output/<app>/ledger.jsonl` as a hash chain: `hash = sha256(prev + canonical entry)`. `qe_status` verifies the chain and reports tampering.
- **SPEC-024** At approval the server stores a fingerprint (sha256 of every document in the gate's phase folders). Changing those documents afterwards reopens the gate, and status shows it as `CHANGED`.
- **SPEC-025** Phase order is enforced, as in the plugin's phase window:

  | Action | Needs gate |
  |---|---|
  | requirements and stories | 0 |
  | plan | 1 |
  | design, data and design reviews | 2 |
  | tests_save (generate), code reviews and sync | 3 |
  | tests_save (heal), execute, heal and trace | 4 |
  | sign | 4, with check 5 passing |

  The workflow (SPEC-073) adds a second, stricter order on top: only its current step can be submitted.

- **SPEC-026** Every tool call on an existing run is appended to that run's own progress log, one JSON line per call: time, sequence, run id, tool, outcome (`ok`, `not-ok`, `refused`, `waiting-for-person`), duration, the sha256 of the arguments, files written, and the first lines of the message. The file is `<app>-<runId>.progress.jsonl`. Its folder follows the install scope, passed as `AGENTIC_QE_MCP_SCOPE`:
  - `user`: `~/.agentic-qe-mcp/runs/<repo>-<hash>/`
  - `project` (default): `<root>/.agentic-qe-mcp/runs/`
  - `local`: `<root>/.agentic-qe-mcp/local/runs/`, with a `.gitignore` that keeps it out of git

### Coverage rules (ported from plugin `coverage.checkGate`)
- **SPEC-030** Gate 1: at least one requirement, and every requirement has source evidence.
- **SPEC-031** Gate 2:
  - Scenario ids match `SC-<AREA>-NNN` and are unique.
  - Every scenario has a level (Unit, Integration or E2E).
  - `totalScenarios` equals the length of the list.
  - Each level is present, or skipped with a reason of at least 10 characters.
  - Every P0 and P1 requirement is in a scenario.
- **SPEC-032** Gate 3:
  - Every scenario has a case.
  - Every case's `planScenarioIds` exist in the plan.
  - Every case has a design confidence review and an audit verdict.
  - No audit verdict is other than COVERS.
  - A review counts only while its subject is unchanged: each review item stores `subject_sha` (the case JSON for design reviews, the case's test files for code reviews). A case or test edited after its review needs a new review, at Gate 3 and at Gate 4.
- **SPEC-033** Gate 4:
  - Every case has a test file whose first 15 lines carry `CASE_ID: <id>`.
  - No marker names something that is not a designed case.
  - Manifest files exist and are not under `docs/` or `qe-output/`.
  - Every test has a code confidence review and a code audit verdict of COVERS.
- **SPEC-034** Gate 5: every designed case has a result from JUnit XML.
- **SPEC-035** Confidence records follow the plugin rubric:
  - **Design** dimensions: source_proven 30, correct_target 25, expected_derivable 25, fixture_validity 20.
  - **Code** dimensions: compilable 30, assertion_integrity 30, import_safety 20, traceability_present 20.
  - Verdict: 100 is APPROVED, 70 to 99 is REVISE, below 70 is REJECT.
  - A cited `file:line` that does not exist turns the item into REJECT (the plugin's `confidence.checkDoc`).

### Phase rules
- **SPEC-040** Requirements: each has an `id`, a `priority` P0 to P3, and evidence. Brownfield evidence is `file:line` plus a quote. The file must exist, the line must be in range, and the quote must appear within 3 lines. Greenfield evidence is a story id that exists.
- **SPEC-041** Stories: each story has acceptance criteria in Given/When/Then form and a priority P0 to P3. Each story has at least 1 Positive, 2 Negative and 1 Exception case. The tool writes `user_stories.json/.md`, `test_cases.csv` and a Jira import CSV.
- **SPEC-042** Generated test files:
  - Their names match the plugin's `TEST_FILE` pattern (`*.test.ts`, `*.spec.js`, `test_*.py`, `*Tests.cs` ...).
  - They are never under `docs/`, `qe-output/`, `node_modules/`, `.git/` or `.qe/`.
  - A `CASE_ID:` comment in the first 15 lines names exactly the file's `caseIds`, and only designed cases.
  - They have no `TODO`, `FIXME` or always-true assertion (`assert True`, `expect(true).toBe(true)`, `assert.ok(true)`).
  - Before writing, the server elicits consent listing every new or changed path, the same as the plugin's "list every path and wait for yes".
- **SPEC-043** A healing write may not lower a test file's assertion count. An application-defect diagnosis may not change test code.
- **SPEC-044** Execution:
  - The command is one of the allowed runners: node:test, vitest, jest, playwright, pytest, maven, gradle, dotnet. Nothing else runs.
  - It runs with `spawn` (no shell), the root as working directory, a timeout (default 15 minutes) and capped output.
  - It runs only after an elicited yes that shows the exact command.
  - Results are read from JUnit XML under `results/` with the plugin's parser.
- **SPEC-045** Sign-off:
  - Every P0/P1 requirement is traced to an executed test.
  - No test failed in the last run (heal, or fix the application, and run again).
  - Check 5 passes.
  - An elicited approval is given.
  - The output carries a sha256 integrity block over test files, results, gate reports and the ledger as it stood before the Gate 5 entry.

### Prompts, skills, resources
- **SPEC-050** Each of the 9 plugin agents is a prompt (`agent-<name>`). Its body is the agent's instructions, with an `app` argument.
- **SPEC-051** Each phase command is a prompt (`qe-<phase>`) that tells the client's model what to produce and which tool to call. In Claude Code these appear as `/mcp__agentic-qe__qe-<phase>`.
- **SPEC-052** The plugin's 11 knowledge skills (with their `references/`) are served through the SDK skills extension (`loadSkills`), and also as resources.
- **SPEC-053** Resources:
  - `qe://{app}/coverage-map` (gate states, every gate's check and the coverage, computed on read)
  - `qe://{app}/ledger`
  - `qe://{app}/doc/{phase}/{file}`

  All are read-only. Paths are realpath-checked.

### Dashboard
- **SPEC-054** `qe_dashboard` starts the plugin's dashboard on 127.0.0.1 for one run of the repository (the newest, or the `app` named; one per root, reused) and returns its link. It needs the key from the link (kept in an HttpOnly, SameSite=Strict cookie), refuses any other `Host` header or cross-site `Origin`, and sends a strict Content-Security-Policy. `agentic-qe-mcp dashboard [root] [port]` serves it without an MCP client.
- **SPEC-065** Dashboard parity with the plugin: overview (verdict, KPIs, next action, coverage gaps, gates, pipeline), a page per gate (saved report, live report, the phase documents), requirements, test cases, traceability, results, defects, evidence and activity (ledger merged with the progress log), rendered documents, a ZIP of the run and live updates through server-sent events. Run documents under `qe-output/<app>/` can be edited and saved from the page with the per-start token, the base SHA (409 on conflict), JSON validation and the secret check; run state, ledger, gate reports, coverage and reviews are not editable. Each save is a `doc_edit` ledger entry, and an edit to an approved gate's documents reopens it. The page approves nothing.

### Guardrails
- **SPEC-061** Following the MCP security practices: tools declare `readOnlyHint`, `destructiveHint` and `idempotentHint`; every input is validated by a schema; stdout carries only protocol messages; the server holds no credentials and passes no tokens through; elicitation forms ask only for a decision, a name or a yes, never a secret; every path is contained in the root with symlinks refused.
- **SPEC-062** Run limits: arguments up to 4 MB per call, 120 calls per tool per minute, 50 files per `qe_tests_save`, test commands from an allowlist run without a shell for at most 900 seconds, documents over 5 MB are not read.
- **SPEC-063** Audit: every call on a run is logged as in SPEC-026, including refused calls and calls waiting for the person.

### Distribution
- **SPEC-064** The server runs the same on macOS, Windows and Linux with Node.js 22 or later. JavaScript runners are started as `node <package bin>` from the repository's own `node_modules` (no npx, no .cmd shims). `python` replaces `python3` on Windows. Windows `.cmd`/`.bat` runners (Maven, Gradle) go through cmd.exe only when every argument is a plain word. Saved paths use forward slashes. npm scripts use no shell-specific commands. CI runs the tests on all three systems.
- **SPEC-060** `build/index.js` (with a shebang) is committed, and `bin.agentic-qe-mcp` points at it, so `npx -y github:sarveshtalele/agentic-qe-mcp` installs only the runtime dependencies and runs. CI fails when `build/` does not match the sources. The README documents install and per-tool approve or block in Claude Code (local, project, user scope), Claude Desktop, Codex, Antigravity and VS Code.
- **SPEC-066** What ships is consistent: the server reports the package version; each skill's scripts ship as bundled `.mjs` files run with plain `node`, and every script, asset and reference a SKILL.md names exists; `npm run pack:mcpb` builds a Claude Desktop extension listing every tool, and a `v*` tag publishes it as a release.

### Skills, hooks and workflows as data (0.3.0)
- **SPEC-070** Skills are folders the server loads at start: `skills/<name>/SKILL.md`, optional `scripts/*.mjs`, `references/`, and `skill.json` (`actions` it may run, `readOnlyScripts`). A skill with actions is a command skill; one without is a capability skill. Unknown action names, broken JSON and broken workflow or hook files stop the server at start, not mid-run. `AGENTIC_QE_MCP_EXTRA_DIR=<folder>` adds that folder's `skills/`, `agents/`, `hooks/` and `workflows/`; a skill there with a package skill's name replaces it.
- **SPEC-071** The server runs skill scripts itself (`skill_run` with `script`, or a workflow script step): `node <script>.mjs` with no shell, the repository as working directory, an environment of `PATH`, `SYSTEMROOT` and `QE_ROOT` only, a 120 s timeout and 5 MB of output. Arguments that look like paths must stay inside the repository. A script not listed in `readOnlyScripts` runs only after the person consents through a form that shows the command.
- **SPEC-072** Hooks are data: `hooks/hooks.json` maps the events `step.before`, `step.after`, `script.before` and `script.after` to ES modules inside the same `hooks/` folder. A module's default export gets the event and may return `{deny}`. A `.before` hook that denies or throws stops the call (fail closed); `.after` hook errors are logged only. Hooks get `findSecret` and `ledger(detail)`, which appends a hash-chained `hook` entry when the run exists. Shipped hooks: `no-secrets` (script arguments) and `ledger` (every step and script).
- **SPEC-073** Workflows are data: `workflows/<name>.json` lists ordered steps: action steps (a skill's action; the model writes the input, or `auto` runs it with none), gate steps (the coverage check, then the person's form) and script steps. A step's `done` is read from disk (gate approved, documents present, last execution passed, every due case has a current review) and `when` skips it (greenfield only, after a failed run), so an edit that reopens a gate makes that step current again. `workflow_next` runs or describes the current step; `workflow_submit` refuses any step but the current one. `qe-lifecycle` is the plugin's lifecycle as 17 steps.
- **SPEC-074** The tools are generic: `skill_list`, `skill_run`, `workflow_list`, `workflow_status`, `workflow_next`, `workflow_submit`, plus `qe_doctor` and `qe_dashboard`. The 18 lifecycle actions keep their names, schemas and rules and run only through `skill_run` and workflow steps. Adding a skill, hook or workflow needs no code change.

## 3. Out of scope for v1
- HTTP transport, OAuth and per-user tool access. These are covered by the design pages in `agentic-qe/docs/mcp-server/`.
- The plugin's terminal panel. `qe_status`, the `qe://{app}/coverage-map` resource and the dashboard (SPEC-054) replace it.
- Proof that a review came from a separate reviewer agent. The plugin captures this from Claude Code's SubagentStop hook, which MCP cannot see. The server records `_capture.via = "mcp"` and the reviewer named by the caller. The README states the limit.
