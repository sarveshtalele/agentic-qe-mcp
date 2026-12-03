<!--
  doc: agentic-qe-mcp README
  created_at: 2026-12-03 22:39 IST
  created_by: Claude (agentic-qe repository session)
-->
# agentic-qe-mcp

**A gated test engineering lifecycle for any repository, as an MCP server.** It brings the [agentic-qe](https://github.com/sarveshtalele/agentic-qe) Claude Code plugin to any MCP client: Claude Code, Codex and VS Code.

Your AI assistant writes the requirements, plan, test cases, test code and reviews. The server checks them against the real repository, saves every output as **JSON and Markdown**, runs the tests, traces each requirement to a result, and keeps a tamper-evident ledger. **A person approves each of the six gates** through a form in the client. The model cannot approve them.

![Dashboard](docs/images/dashboard.png)

| | |
|---|---|
| Protocol | MCP 2026-07-28 over stdio. 2025-era clients are served too. TypeScript SDK v2 |
| Tools | 19: lifecycle, analysis, build, release, dashboard ([reference](docs/tools.md)) |
| Prompts | 23: `qe-<phase>` for each plugin command, `agent-<name>` for each plugin agent |
| Skills | 11 plugin skills through the MCP skills extension |
| Outputs | `qe-output/<app>/NN-phase/<doc>.json` + `.md`, ledger, coverage map, per-run progress log |
| Runners | node --test, Vitest, Jest, Playwright, pytest, Maven, Gradle, dotnet test |
| Requires | Node.js 22 or later, on macOS, Windows or Linux |

## Contents

- [How it works](#how-it-works)
- [Install](#install)
- [Claude Code](#claude-code)
- [Codex](#codex)
- [VS Code](#vs-code)
- [Using it](#using-it)
- [Outputs and progress logs](#outputs-and-progress-logs)
- [Dashboard](#dashboard)
- [Configuration](#configuration)
- [Rules and guardrails](#rules-and-guardrails)
- [Development](#development)
- [Documentation](#documentation)

## How it works

```mermaid
flowchart LR
  A[qe_start<br/>Gate 0] --> B[qe_discover] --> C[requirements<br/>Gate 1] --> D[plan<br/>Gate 2] --> E[design + reviews<br/>Gate 3] --> F[tests + code reviews<br/>Gate 4] --> G[execute / heal] --> H[trace] --> I[qe_sign<br/>Gate 5]
```

1. The model reads the repository with the `qe-<phase>` prompt and writes that phase's content.
2. The matching tool checks it by code. Evidence must exist in the repository, ids must be valid, the rubric arithmetic must add up and every scenario must be covered. The tool then saves it.
3. At each gate the server runs the coverage check. If the check passes, it asks the person to approve or reject.
4. Approval is recorded in a hash-chained ledger with a fingerprint of the approved documents. A later edit reopens the gate.

See [docs/architecture.md](docs/architecture.md) for the diagrams.

## Install

The repository is private, so you need access on GitHub.

```bash
git clone https://github.com/sarveshtalele/agentic-qe-mcp.git
```

```bash
cd agentic-qe-mcp && npm install
```

`npm install` builds the server (`prepare` runs `tsc`). The entry point is `build/index.js`. In the examples below, replace `/ABS/PATH/agentic-qe-mcp` with the folder you cloned into.

### Windows

The server runs the same on Windows, macOS and Linux (CI tests all three). On Windows:

- Use the full path to `build\index.js` in the commands below, for example `node C:\Users\you\agentic-qe-mcp\build\index.js`. In JSON and TOML, write it with forward slashes (`C:/Users/you/agentic-qe-mcp/build/index.js`) or doubled backslashes.
- `claude mcp add` and `codex mcp add` work the same in PowerShell.
- pytest runs as `python -m pytest`. Maven and Gradle run through their `.cmd`/`.bat` files.

Check it:

```bash
node /ABS/PATH/agentic-qe-mcp/build/index.js dashboard . 0
```

This starts only the dashboard and prints its link. Stop it with Ctrl+C.

## Claude Code

Claude Code keeps MCP servers in three scopes. When the same name is defined in more than one, it uses only the highest-precedence definition and does not merge them:

| Precedence | Scope | Stored in | Who sees it | Set `AGENTIC_QE_MCP_SCOPE` to | Progress logs go to |
|---|---|---|---|---|---|
| 1 | local (default) | `~/.claude.json`, under this project | you, in this project | `local` | `<repo>/.agentic-qe-mcp/local/runs/` (gitignored) |
| 2 | project | `.mcp.json` in the repository | everyone who clones it | `project` | `<repo>/.agentic-qe-mcp/runs/` |
| 3 | user | `~/.claude.json` | you, in every project | `user` | `~/.agentic-qe-mcp/runs/<repo>-<hash>/` |

Claude Code sets `CLAUDE_PROJECT_DIR` for stdio servers, so the server works on the project you opened.

### Local scope (only you, only this project)

Run this in the project you want to test:

```bash
claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- node /ABS/PATH/agentic-qe-mcp/build/index.js
```

Keep an option such as `--transport stdio` between `--env` and the server name: otherwise the CLI reads the name as another `KEY=value` pair and refuses it.

### Project scope (shared with the team through git)

Run the same command with `--scope project` (and `AGENTIC_QE_MCP_SCOPE=project`), or commit this `.mcp.json` at the repository root:

```json
{
  "mcpServers": {
    "agentic-qe": {
      "type": "stdio",
      "command": "node",
      "args": ["/ABS/PATH/agentic-qe-mcp/build/index.js"],
      "env": { "AGENTIC_QE_MCP_SCOPE": "project" },
      "timeout": 900000
    }
  }
}
```

`timeout` is in milliseconds. It lets `qe_tests_execute` run a long suite: the server allows up to 900 s. Claude Code asks each person to approve a project-scoped server the first time. A cloned repository cannot approve its own servers.

### User scope (you, in every project)

```bash
claude mcp add --scope user --env AGENTIC_QE_MCP_SCOPE=user --transport stdio agentic-qe -- node /ABS/PATH/agentic-qe-mcp/build/index.js
```

### settings.json

MCP servers are defined in `.mcp.json` or `~/.claude.json`, as above, not in `settings.json`. `settings.json` controls approval and permissions:

```json
{
  "enabledMcpjsonServers": ["agentic-qe"],
  "permissions": {
    "allow": [
      "mcp__agentic-qe__qe_status",
      "mcp__agentic-qe__qe_gate_check",
      "mcp__agentic-qe__qe_doctor",
      "mcp__agentic-qe__qe_dashboard"
    ]
  }
}
```

- Put `enabledMcpjsonServers` in your own `~/.claude/settings.json` or `.claude/settings.local.json`. In an untrusted folder, Claude Code ignores it when it comes from the project's committed `.claude/settings.json`.
- Allow-listing only read tools keeps Claude Code's own prompt on every tool that writes. Gate and consent forms appear either way, because they come from the server.

Check with `claude mcp list`, or `/mcp` inside Claude Code. Prompts appear as slash commands, for example `/mcp__agentic-qe__qe-start shop`.

## Codex

Codex keeps MCP servers in `~/.codex/config.toml` (all projects). A trusted project can also use `.codex/config.toml`. The Codex CLI, the IDE extension and the ChatGPT desktop app share this file.

```bash
codex mcp add agentic-qe --env AGENTIC_QE_MCP_SCOPE=user -- node /ABS/PATH/agentic-qe-mcp/build/index.js
```

Or edit the file:

```toml
[mcp_servers.agentic-qe]
command = "node"
args = ["/ABS/PATH/agentic-qe-mcp/build/index.js"]
env = { AGENTIC_QE_MCP_SCOPE = "user" }
startup_timeout_sec = 20
tool_timeout_sec = 900
default_tools_approval_mode = "writes"
```

- Codex's default tool timeout is 60 s. Raise `tool_timeout_sec` so test runs can finish.
- Codex does not set `CLAUDE_PROJECT_DIR`. Pass the repository as each tool's `root` argument, or set `QE_ROOT` in `env` (or `cwd`) in a project's `.codex/config.toml`.
- Gate approvals need a client that shows MCP elicitation forms. If the client cannot show them, the gate tools refuse.

Check with `codex mcp list`.

## VS Code

Add `.vscode/mcp.json` to the workspace:

```json
{
  "servers": {
    "agentic-qe": {
      "type": "stdio",
      "command": "node",
      "args": ["/ABS/PATH/agentic-qe-mcp/build/index.js"],
      "env": { "AGENTIC_QE_MCP_SCOPE": "project", "QE_ROOT": "${workspaceFolder}" }
    }
  }
}
```

## Using it

Ask your assistant in plain words, or run the prompts:

```text
/mcp__agentic-qe__qe-start shop        Gate 0: you approve mode, scope, frameworks and the paths it creates
/mcp__agentic-qe__qe-discover shop
/mcp__agentic-qe__qe-requirements shop then Gate 1
/mcp__agentic-qe__qe-plan shop         then Gate 2
/mcp__agentic-qe__qe-design shop       reviews, then Gate 3
/mcp__agentic-qe__qe-generate shop     you consent to the test files, code reviews, then Gate 4
/mcp__agentic-qe__qe-execute shop      you consent to the exact command
/mcp__agentic-qe__qe-trace shop
/mcp__agentic-qe__qe-sign shop         Gate 5: the signer approves
```

Every tool result ends with `Next:`, the step to run next. `qe_status` shows the gates, the ledger and the next step at any time.

## Outputs and progress logs

```text
qe-output/<app>/
  run.json  ledger.jsonl  coverage-map.json|.md  status.json|.md
  00-intake/        scope, manifest, gate-0-report
  01-discovery/     architecture (languages, runners, every existing test file)
  02-requirements/  requirements, user_stories, test_cases.csv, jira_import.csv, gate-1-report
  03-plan/          strategy, plan, gate-2-report
  04-design/        test_cases, fixtures, confidence, audit, gate-3-report
  05-generation/    manifest, confidence, audit, gate-4-report
  06-execution/     summary
  07-healing/       audit_log
  08-traceability/  matrix
  09-release/       signoff (with a SHA-256 integrity block), gate-5-report
```

Every document is a `.json` file with a `.md` twin. Both carry the same metadata: `doc_id`, `created_at`, `created_by`, `mode`, `source_commit`, `app` and `phase`.

Each run also has its own progress log, `<app>-<runId>.progress.jsonl`. It has one line per tool call on that run, in the folder of the install scope (see the table under [Claude Code](#claude-code)):

```json
{"at":"2026-12-03T22:36:24+05:30","seq":19,"run_id":"20261203T223624-38fdec","app":"aqe","tool":"qe_tests_execute","outcome":"ok","duration_ms":128,"args_sha256":"…","files":3,"message":"PASS: 4 passed, 0 failed, 0 skipped; 4 of 4 designed cases have a result."}
```

## Dashboard

Ask for `qe_dashboard`, or run it on its own:

```bash
node /ABS/PATH/agentic-qe-mcp/build/index.js dashboard /path/to/repo 4180
```

It serves a read-only page on `127.0.0.1` and refreshes live as files change. The page shows:
- the gates and the gaps each check found
- the ledger state
- coverage counts
- every document
- the progress log

The link carries an access key. Do not share it.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `QE_ROOT` | `CLAUDE_PROJECT_DIR`, then the working folder | Repository under test, when a tool gets no `root` |
| `AGENTIC_QE_MCP_SCOPE` | `project` | Where progress logs go: `user`, `project` or `local` |
| `AGENTIC_QE_MCP_DASHBOARD_PORT` | `4180` | First port the dashboard tries (then the next 10). `0` picks a free one |
| `AGENTIC_QE_MCP_LEDGER_KEY` | none | Adds an HMAC to every ledger entry. Keep the key outside the repository |

## Rules and guardrails

The rules are enforced by code. They do not depend on the model following instructions. Full list: [docs/security.md](docs/security.md).

- **People decide.** Gates, test-file writes and test runs need a person's answer in a form. Declining changes nothing.
- **Evidence or refusal.** Requirements must quote the repository, and reviews must cite `path:line` lines that exist. Tests must name their designed case ids.
- **Contained.** Paths stay inside the root, with no symlinks. Existing tests are never overwritten. Runners come from an allowlist and run without a shell, with a timeout.
- **Limits.** Arguments up to 4 MB per call, 120 calls per tool per minute and 50 files per save. Secrets are refused in any document.
- **Audit.** The ledger is a hash chain, with an optional HMAC. Fingerprints reopen edited gates. Every call is in the run's progress log. The release has an integrity block.

The server cannot prove that a review came from an independent reviewer. The plugin could, through a Claude Code hook. Run the `agent-confidence-reviewer` and `agent-coverage-auditor` prompts in a fresh context.

## Development

```bash
npm install
```

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run docs
```

- `npm test` builds the server, then runs the stdio end-to-end suite and the progress tests (17 tests named after the spec ids).
- `npm run test:e2e` runs the dashboard tests in Playwright (Chromium). It needs a free local port.
- `npm run docs` regenerates [docs/tools.md](docs/tools.md) from the built server.

`node test/e2e-agentic-qe.mjs` runs the whole lifecycle on a snapshot of the agentic-qe plugin in `.e2e/agentic-qe`.

The code follows [specs/SPEC.md](specs/SPEC.md). Change the spec first, then the code and the tests that name the spec id.

## Documentation

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Context, components, lifecycle, gate approval sequence, data layout, dashboard, install scopes |
| [docs/security.md](docs/security.md) | Rules and guardrails, run limits, audit, rules for the model |
| [docs/tools.md](docs/tools.md) | Every tool, prompt and resource (generated) |
| [specs/SPEC.md](specs/SPEC.md) | The specification, requirement by requirement |
| [specs/mapping.md](specs/mapping.md) | How each plugin command, hook, agent and skill maps to the server |
| [progress.md](progress.md) | Build log |
