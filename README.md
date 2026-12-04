<!--
  doc: agentic-qe-mcp README
  created_at: 2026-12-03 22:39 IST
  created_by: Claude (agentic-qe repository session)
-->
# agentic-qe-mcp

[![CI](https://github.com/sarveshtalele/agentic-qe-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/sarveshtalele/agentic-qe-mcp/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/sarveshtalele/agentic-qe-mcp)](https://github.com/sarveshtalele/agentic-qe-mcp/releases)
![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22-339933)
![macOS | Windows | Linux](https://img.shields.io/badge/os-macOS%20%7C%20Windows%20%7C%20Linux-informational)
![MCP](https://img.shields.io/badge/MCP-2026--07--28-blueviolet)

**A gated test engineering lifecycle for any repository, as an MCP server.** It brings the [agentic-qe](https://github.com/sarveshtalele/agentic-qe) Claude Code plugin to any MCP client: Claude Code, Claude Desktop, Codex, Antigravity and VS Code.

Your AI assistant writes the requirements, plan, test cases, test code and reviews. The server checks each of them against the real repository, saves every output as **JSON and Markdown**, runs the tests, traces each requirement to a result and keeps a tamper-evident ledger. **A person approves each of the six gates** through a form in the client. The model cannot approve them.

![Dashboard](docs/images/dashboard.png)

## Features

- **Six human gates.** Intake, requirements, plan, design, test code and release. Each needs a person's answer in a form; the approval is recorded with a fingerprint, and a later edit reopens the gate.
- **Evidence or refusal.** Requirements must quote the file and line they come from. Reviews must cite lines that exist. Tests must name the case they implement. The server checks this by code, not by asking the model.
- **Runs your tests.** node --test, Vitest, Jest, Playwright, pytest, Maven, Gradle and dotnet test, from an allowlist, without a shell, after you consent to the exact command.
- **Live dashboard.** Gates, requirements, cases, traceability, results, defects, evidence and activity. Edit and save documents from the page; download the run as a ZIP.
- **Audit trail.** A hash-chained ledger, a per-run progress log of every tool call, and a SHA-256 integrity block at sign-off.
- **Skills, hooks and workflows as data.** The lifecycle is a JSON workflow of skills that the server runs in order: it picks the step, the model only writes its content. Each skill also runs on its own. Add a skill, hook or workflow by adding files: no code change.
- **Any client, any OS.** One `npx` command, no clone, no build. Per-tool approve or block in every client. macOS, Windows and Linux, tested in CI.

| | |
|---|---|
| Install | `npx -y github:sarveshtalele/agentic-qe-mcp`: no clone, no build |
| Tools | 8: `workflow_next`, `workflow_submit`, `workflow_status`, `workflow_list`, `skill_run`, `skill_list`, `qe_doctor`, `qe_dashboard` ([reference](docs/tools.md)) |
| Skills | 26: 15 command skills (`qe-start` ... `qe-sign`, one per lifecycle step) and 11 capability skills, with 15 scripts the server runs |
| Workflow | `qe-lifecycle`: 17 steps, 6 gates, run by the server in order |
| Prompts | 24: `qe-<phase>` for each command skill, `agent-<name>` for each reviewer and specialist |
| Outputs | `qe-output/<app>/NN-phase/<doc>.json` + `.md`, ledger, coverage map, progress log |
| Protocol | MCP 2026-07-28 over stdio (2025-era clients are served too), TypeScript SDK v2 |
| Requires | Node.js 22 or later and Git |

## Contents

- [Quick start](#quick-start)
- [Installation](#installation)
- [How it works](#how-it-works)
- [Add your own skills, hooks and workflows](#add-your-own-skills-hooks-and-workflows)
- [Approve or block each tool](#approve-or-block-each-tool)
- Clients: [Claude Code](#claude-code) · [Claude Desktop](#claude-desktop) · [Codex](#codex) · [Antigravity](#antigravity) · [VS Code](#vs-code)
- [Step-by-step guide](#step-by-step-guide)
- [Outputs and progress logs](#outputs-and-progress-logs)
- [Dashboard](#dashboard)
- [Skills and their scripts](#skills-and-their-scripts)
- [Troubleshooting](#troubleshooting)
- [Configuration](#configuration)
- [Rules and guardrails](#rules-and-guardrails)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Documentation](#documentation)

## Quick start

Five minutes, with Claude Code as the client. Each step is explained under [Installation](#installation).

1. Install **Node.js 22+**, **Git** and the **GitHub CLI** ([how](#1-prerequisites)).
2. Give Git access to the repository (it is private):
   ```bash
   gh auth login
   ```
   ```bash
   gh auth setup-git
   ```
3. Check that the server downloads and runs. It prints the version:
   ```bash
   npx -y github:sarveshtalele/agentic-qe-mcp --version
   ```
4. In the project you want to test, add the server to Claude Code (for all projects instead, use `--scope user`: see [one project or all projects](#4-add-it-to-your-client-one-project-or-all-projects)).

   macOS and Linux:
   ```bash
   claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
   ```
   Windows:
   ```bash
   claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- cmd /c npx -y github:sarveshtalele/agentic-qe-mcp
   ```
5. Start `claude` in that project and type `/mcp`: `agentic-qe` shows as connected with 8 tools. Then ask *"Start an agentic-qe run called shop"* and follow the [step-by-step guide](#step-by-step-guide).

> **Do not run the server by hand to "start" it.** Your MCP client starts it and talks to it over stdin and stdout. Run in a terminal without arguments, it prints its help and exits. That is expected, not a hang.

## Installation

### 1. Prerequisites

You need Node.js 22 or later (it brings `npm` and `npx`), Git, and the GitHub CLI for access to the private repository.

| System | Install |
|---|---|
| Windows 10/11 | In PowerShell or cmd, run `winget install OpenJS.NodeJS.LTS`, `winget install Git.Git` and `winget install GitHub.cli`. Then **close and reopen the terminal** so `node`, `npx` and `git` are found. |
| macOS | With [Homebrew](https://brew.sh): `brew install node git gh` |
| Linux | Node with [nvm](https://github.com/nvm-sh/nvm): `nvm install 22`. Git and gh from your package manager, for example `sudo apt install git gh` |

Check the versions:

```bash
node -v
```

```bash
git --version
```

`node -v` must print `v22` or higher.

### 2. Access to the repository

The repository is private, so npx fetches it with Git as you. Sign in once with the GitHub CLI and let Git use that sign-in:

```bash
gh auth login
```

```bash
gh auth setup-git
```

Check that Git can read the repository. It prints a list of commits and branches, without asking for a password:

```bash
git ls-remote https://github.com/sarveshtalele/agentic-qe-mcp.git
```

An SSH key on your GitHub account works too.

### 3. Check the server

```bash
npx -y github:sarveshtalele/agentic-qe-mcp --version
```

The first run downloads the repository and its two runtime dependencies into the npm cache, which takes a little while. Later runs start at once. The server is already built (`build/` is committed, and CI checks that it matches the sources), so nothing compiles on your machine and you never clone the repository.

Other commands:

| Command | What it does |
|---|---|
| `npx -y github:sarveshtalele/agentic-qe-mcp --help` | Prints the help, with the line to add it to Claude Code |
| `npx -y github:sarveshtalele/agentic-qe-mcp dashboard . 0` | Serves the dashboard for the current folder on a free port; stop with Ctrl+C |

### 4. Add it to your client: one project or all projects

Choose where the server is available:

- **Project:** only in one repository. The config file lives in the repository, so you can commit it and everyone who clones the repository gets the server.
- **Global:** in every project you open, for you only. The config lives in your home folder.

| Client | Project | Global |
|---|---|---|
| Claude Code | `.mcp.json` in the repository (`--scope project`), or private to you in this project (`--scope local`) | `~/.claude.json` (`--scope user`) |
| Codex | `.codex/config.toml` in the repository (trusted projects) | `~/.codex/config.toml` |
| Antigravity | `.agents/mcp_config.json` in the workspace | `~/.gemini/config/mcp_config.json` |
| VS Code | `.vscode/mcp.json` in the workspace | your user profile's `mcp.json` |
| Claude Desktop | (no projects: set `QE_ROOT` to the repository) | Settings > Extensions |

#### Claude Code: project or global

Run these in the repository you want to test. On Windows, replace `-- npx` with `-- cmd /c npx`.

Project, shared through Git (writes `.mcp.json`; commit it):

```bash
claude mcp add --scope project --env AGENTIC_QE_MCP_SCOPE=project --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
```

Project, only for you (nothing is committed):

```bash
claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
```

Global, every project you open:

```bash
claude mcp add --scope user --env AGENTIC_QE_MCP_SCOPE=user --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
```

Check with `claude mcp list`. Remove with `claude mcp remove agentic-qe --scope <project|local|user>`.

#### Codex: project or global

Global (writes `~/.codex/config.toml`; on Windows, replace `-- npx` with `-- cmd /c npx`):

```bash
codex mcp add agentic-qe --env AGENTIC_QE_MCP_SCOPE=user -- npx -y github:sarveshtalele/agentic-qe-mcp
```

Project: put the `[mcp_servers.agentic-qe]` block from [Codex](#codex) in `.codex/config.toml` at the repository root, with `env = { QE_ROOT = "/ABS/PATH/to/the/repo", AGENTIC_QE_MCP_SCOPE = "project" }`. Codex reads it once you trust the project.

#### Antigravity: project or global

Global: add the block from [Antigravity](#antigravity) to `~/.gemini/config/mcp_config.json` (on Windows `%USERPROFILE%\.gemini\config\mcp_config.json`), with `QE_ROOT` set to the repository.

Project: put the same block in `.agents/mcp_config.json` at the workspace root.

#### VS Code: project or global

Project: commit `.vscode/mcp.json` from [VS Code](#vs-code).

Global (macOS and Linux shell):

```bash
code --add-mcp '{"name":"agentic-qe","command":"npx","args":["-y","github:sarveshtalele/agentic-qe-mcp"]}'
```

On Windows, open the Command Palette, run **MCP: Add Server**, choose **Command (stdio)**, enter `cmd /c npx -y github:sarveshtalele/agentic-qe-mcp`, name it `agentic-qe` and choose **Global**.

#### Claude Desktop: project or global

Claude Desktop has only global servers. Install the `.mcpb` extension from the [releases](https://github.com/sarveshtalele/agentic-qe-mcp/releases) and pick the project folder when it asks. See [Claude Desktop](#claude-desktop).

**Windows.** Most clients start a server without a shell, and on Windows `npx` is a `.cmd` file that cannot start that way: the client reports `spawn npx ENOENT` or the server never connects. Use `cmd` as the command and put `/c npx` before the arguments. Each client section shows the Windows form. In JSON and TOML, write paths with forward slashes (`C:/Users/you/repo`) or doubled backslashes.

### Versions and updates

Without a tag you get the newest commit on `main`. To fix the version, add a tag from the [releases](https://github.com/sarveshtalele/agentic-qe-mcp/releases), for example `github:sarveshtalele/agentic-qe-mcp#v0.2.1`, in the client's command. To update, change the tag and restart the client.

## How it works

```mermaid
flowchart LR
  A[start<br/>Gate 0] --> B[discover] --> C[requirements] --> G1{{Gate 1}} --> D[plan] --> G2{{Gate 2}} --> E[design + reviews] --> G3{{Gate 3}} --> F[test code + reviews] --> G4{{Gate 4}} --> X[execute / heal] --> H[trace] --> I[sign<br/>Gate 5]
```

The server is an engine. Skills (`skills/`), agents (`agents/`), hooks (`hooks/`) and workflows (`workflows/`) are files it loads; `workflows/qe-lifecycle.json` is the plugin's lifecycle as 17 steps.

1. The model calls `workflow_next {app}`. The server decides the current step from what is on disk: gates approved, documents saved, the last test result.
2. For a step the model writes (requirements, plan, cases, test code, reviews), `workflow_next` returns the skill's instructions, the agents to use and the input schema. The model sends its work back with `workflow_submit {app, step, input}`. The server refuses any step but the current one.
3. The step's action checks the input by code. Evidence must exist in the repository, ids must be valid, the rubric arithmetic must add up and every scenario must be covered. Then it saves JSON and Markdown.
4. At a gate step the server runs the coverage check. If the check passes, it asks the person to approve or reject. Approval is recorded in a hash-chained ledger with a fingerprint of the approved documents; a later edit reopens the gate and makes its step current again.
5. Hooks run around every step and script (`step.before/after`, `script.before/after`). A `.before` hook can stop the call.

Each skill also runs on its own with `skill_run`: `{skill}` returns its instructions, `{skill, app, input}` runs its action with the same checks and gates, and `{skill, script, args}` has the server run one of its scripts.

| You want to | Call |
|---|---|
| Run the lifecycle | `workflow_next {app}`, then `workflow_submit {app, step, input}`; repeat |
| See where a run stands | `workflow_status {app}`, or `skill_run {skill: "qe-panel", app, input: {}}` |
| Run one step on its own | `skill_run {skill: "qe-plan", app, input}` |
| Run a skill script | `skill_run {skill: "planning-tests", script: "calculate-risk", args: [...]}` |
| Open the dashboard | `qe_dashboard` |

See [docs/architecture.md](docs/architecture.md) for the diagrams.

## Add your own skills, hooks and workflows

**Step-by-step guide: [docs/extending.md](docs/extending.md).** It walks through adding a skill, running it with `skill_run`, adding a hook and a workflow, changing the shipped ones, and adding a new action in code. A working example (a skill with two scripts, a hook and a workflow) is in [examples/extra/](examples/extra/).

In short:

1. Make a folder with `skills/`, `hooks/`, `workflows/` and `agents/` as needed (layout below).
2. Set `AGENTIC_QE_MCP_EXTRA_DIR` to its absolute path in the server's `env`, and restart the server.
3. Check with `skill_list` (and `workflow_list`).
4. Run a skill: `skill_run {skill}` for its instructions, `{skill, script, args}` to run a script, `{skill, app, input}` to run its action. Run a workflow with `workflow_next` until it is complete.
5. To change a shipped skill or workflow, copy it into your folder under the same name and edit the copy.

Put them in a folder and point the server at it with `AGENTIC_QE_MCP_EXTRA_DIR=<folder>`. The folder has the same layout as the package; a skill there with a package skill's name replaces it. The server checks every file at start and refuses to start on a broken one, so mistakes show up at once, not mid-run.

```text
<folder>/
  skills/my-skill/SKILL.md          instructions (frontmatter: name, description)
  skills/my-skill/skill.json        {"actions": ["qe_plan_save"], "readOnlyScripts": ["scan"]}  (optional)
  skills/my-skill/scripts/scan.mjs  run by the server with node; not read-only means it asks the person first
  agents/my-reviewer.md             becomes the agent-my-reviewer prompt
  hooks/hooks.json                  {"hooks": {"step.before": [{"module": "./policy.mjs"}]}}
  hooks/policy.mjs                  export default (e) => (e.action === "qe_tests_execute" ? { deny: "no test runs here" } : undefined)
  workflows/my-flow.json            {"name": "my-flow", "description": "...", "steps": [...]}
```

- **Skill.** A folder with `SKILL.md`. `skill.json` lists the actions it may run (any of the 18 in [docs/tools.md](docs/tools.md)) and which scripts only read.
- **Hook.** An ES module whose default export gets the event (`event`, `app`, `root`, `workflow`, `step`, `skill`, `action` or `script`, `args`, `ok`) plus `findSecret` and `ledger(detail)`. Return `{deny: "reason"}` from a `.before` hook to stop the call. A `.before` hook that throws also stops it.
- **Workflow step.** One of:
  - `{"id", "skill", "action", "args"?, "agents"?, "auto"?, "when"?, "done"}`: the model writes the input (or, with `"auto": true`, the server runs it).
  - `{"id", "gate": 1-4}`: the coverage check, then the person's form.
  - `{"id", "skill", "script", "scriptArgs": ["{app}"], "done"}`: the server runs a skill script.

  `done` is read from disk: `{"gate": n}`, `{"doc": "plan.plan"}`, `{"docs": [...]}`, `{"executionPassed": true}`. `when` skips a step: `{"mode": "greenfield"}` or `{"executionFailed": true}`.

## Approve or block each tool

Every client lists the server's 8 tools and lets you allow, ask for or block each one. The gate, file-write, script and test-run forms come from the server itself, so they appear whatever you choose here. A sensible default:

| Group | Tools | Suggested setting |
|---|---|---|
| Read and report | `workflow_status`, `workflow_list`, `skill_list`, `qe_doctor`, `qe_dashboard` | Allow |
| Do the work | `workflow_next`, `workflow_submit`, `skill_run` | Ask, or allow once you trust the flow (approvals, writes to your repository and test runs still ask through the server's forms) |

To block one action, for example running tests from the assistant, add a `step.before` hook that denies it (see [Add your own skills, hooks and workflows](#add-your-own-skills-hooks-and-workflows)). Blocking `skill_run` and `workflow_*` in the client stops all work.

## Claude Code

Claude Code keeps MCP servers in three scopes. When the same name is defined in more than one, it uses only the highest-precedence definition and does not merge them:

| Precedence | Scope | Stored in | Who sees it | Set `AGENTIC_QE_MCP_SCOPE` to | Progress logs go to |
|---|---|---|---|---|---|
| 1 | local (default) | `~/.claude.json`, under this project | you, in this project | `local` | `<repo>/.agentic-qe-mcp/local/runs/` (gitignored) |
| 2 | project | `.mcp.json` in the repository | everyone who clones it | `project` | `<repo>/.agentic-qe-mcp/runs/` |
| 3 | user | `~/.claude.json` | you, in every project | `user` | `~/.agentic-qe-mcp/runs/<repo>-<hash>/` |

Claude Code sets `CLAUDE_PROJECT_DIR` for stdio servers, so the server works on the project you opened.

**Local scope** (only you, only this project). Run in the project you want to test:

```bash
claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
```

On Windows (PowerShell or cmd):

```bash
claude mcp add --scope local --env AGENTIC_QE_MCP_SCOPE=local --transport stdio agentic-qe -- cmd /c npx -y github:sarveshtalele/agentic-qe-mcp
```

Keep an option such as `--transport stdio` between `--env` and the server name. Otherwise the CLI reads the name as another `KEY=value` pair and refuses it.

**User scope** (you, in every project): the same command with `--scope user` and `AGENTIC_QE_MCP_SCOPE=user`.

**Project scope** (shared through git): the same command with `--scope project`, or commit this `.mcp.json` at the repository root (on Windows: `"command": "cmd"`, `"args": ["/c", "npx", "-y", "github:sarveshtalele/agentic-qe-mcp"]`):

```json
{
  "mcpServers": {
    "agentic-qe": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:sarveshtalele/agentic-qe-mcp"],
      "env": { "AGENTIC_QE_MCP_SCOPE": "project" },
      "timeout": 900000
    }
  }
}
```

`timeout` is in milliseconds. It lets `qe_tests_execute` run a long suite: the server allows up to 900 s. Claude Code asks each person to approve a project-scoped server the first time. A cloned repository cannot approve its own servers.

**Per-tool permissions** go in `settings.json`, not in `.mcp.json`. Put this in `.claude/settings.json` (shared) or `.claude/settings.local.json` (yours):

```json
{
  "enabledMcpjsonServers": ["agentic-qe"],
  "permissions": {
    "allow": [
      "mcp__agentic-qe__workflow_status", "mcp__agentic-qe__workflow_list", "mcp__agentic-qe__skill_list",
      "mcp__agentic-qe__qe_doctor", "mcp__agentic-qe__qe_dashboard"
    ],
    "ask": [
      "mcp__agentic-qe__workflow_next", "mcp__agentic-qe__workflow_submit", "mcp__agentic-qe__skill_run"
    ],
    "deny": []
  }
}
```

- A tool in `deny` is blocked. A tool in no list follows your permission mode: Claude Code asks before it runs.
- In an untrusted folder, Claude Code ignores `enabledMcpjsonServers` from the committed `.claude/settings.json`. Put it in your own `~/.claude/settings.json` or `.claude/settings.local.json`.

Check with `claude mcp list`, or `/mcp` inside Claude Code: it lists each tool. Prompts appear as slash commands, for example `/mcp__agentic-qe__qe-start shop`.

## Claude Desktop

**As an extension (one click).** Download `agentic-qe.mcpb` from the repository's [Releases](https://github.com/sarveshtalele/agentic-qe-mcp/releases), or build it with `npm run pack:mcpb`. Then double-click it, or drag it into Claude Desktop, or use **Settings > Extensions > Advanced settings > Install Extension**. Claude Desktop shows the 8 tools before you install and asks for the **project folder** (the repository under test) and the progress-log scope. The extension bundles the server in one file: it needs Node.js 22 but no npx and no GitHub access.

After install, the extension appears under **Settings > Extensions** with its tools listed. Turn tools on or off there, and set whether each one needs your approval. The available controls depend on your Claude Desktop version.

**As a configured server.** Add it to `claude_desktop_config.json` (**Settings > Developer > Edit Config**). Claude Desktop has no project of its own, so set `QE_ROOT`:

```json
{
  "mcpServers": {
    "agentic-qe": {
      "command": "npx",
      "args": ["-y", "github:sarveshtalele/agentic-qe-mcp"],
      "env": { "QE_ROOT": "/ABS/PATH/to/your/repo", "AGENTIC_QE_MCP_SCOPE": "project" }
    }
  }
}
```

On Windows use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "github:sarveshtalele/agentic-qe-mcp"]`. Restart Claude Desktop after editing.

## Codex

Codex keeps MCP servers in `~/.codex/config.toml` (all projects). A trusted project can also use `.codex/config.toml`. The Codex CLI, the IDE extension and the desktop app share this file.

```bash
codex mcp add agentic-qe --env AGENTIC_QE_MCP_SCOPE=user -- npx -y github:sarveshtalele/agentic-qe-mcp
```

Or edit the file. This version also sets the approval for each tool:

```toml
[mcp_servers.agentic-qe]
command = "npx"                       # Windows: command = "cmd", args = ["/c", "npx", "-y", "github:sarveshtalele/agentic-qe-mcp"]
args = ["-y", "github:sarveshtalele/agentic-qe-mcp"]
env = { AGENTIC_QE_MCP_SCOPE = "user" }
startup_timeout_sec = 120             # the first npx download can take a while
tool_timeout_sec = 900                # test runs; the default is 60 s
default_tools_approval_mode = "prompt"
# enabled_tools = ["workflow_status", "workflow_next"]   # allow list: only these are offered
# disabled_tools = ["skill_run"]                         # deny list, applied after enabled_tools

[mcp_servers.agentic-qe.tools.workflow_status]
approval_mode = "auto"
[mcp_servers.agentic-qe.tools.skill_list]
approval_mode = "auto"
[mcp_servers.agentic-qe.tools.qe_doctor]
approval_mode = "auto"
[mcp_servers.agentic-qe.tools.qe_dashboard]
approval_mode = "auto"
```

- Codex does not set `CLAUDE_PROJECT_DIR`. Pass the repository as each tool's `root` argument, or set `QE_ROOT` in `env` (or `cwd`) in a project's `.codex/config.toml`.
- Gate approvals, consent and sign-off need a client that shows MCP elicitation forms. Without them, those steps wait and nothing is approved.

Check with `codex mcp list`.

## Antigravity

Antigravity (app, IDE and CLI) reads `~/.gemini/config/mcp_config.json` for all projects, or `<workspace>/.agents/mcp_config.json` for one workspace. In the IDE: the agent panel's **…** menu > **MCP Servers** > **Manage MCP Servers** > **View raw config**. In the app: **Customizations** > **Installed** > **MCP Servers**.

```json
{
  "mcpServers": {
    "agentic-qe": {
      "command": "npx",
      "args": ["-y", "github:sarveshtalele/agentic-qe-mcp"],
      "env": { "QE_ROOT": "/ABS/PATH/to/your/repo", "AGENTIC_QE_MCP_SCOPE": "project" },
      "timeoutSeconds": 900,
      "disabledTools": []
    }
  }
}
```

- On Windows use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "github:sarveshtalele/agentic-qe-mcp"]`.
- `disabledTools` blocks the tools you list. `enabledTools` instead offers only the tools you list. The MCP Servers page also lets you disable, restart or delete the server.
- `timeoutSeconds` covers start-up and each tool call (defaults 300 s and 180 s). 900 lets a test run finish.

## VS Code

Add `.vscode/mcp.json` to the workspace (on Windows: `"command": "cmd"`, `"args": ["/c", "npx", "-y", "github:sarveshtalele/agentic-qe-mcp"]`):

```json
{
  "servers": {
    "agentic-qe": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:sarveshtalele/agentic-qe-mcp"],
      "env": { "AGENTIC_QE_MCP_SCOPE": "project", "QE_ROOT": "${workspaceFolder}" }
    }
  }
}
```

The Chat view's tool picker lists each tool with a checkbox to turn it on or off.

## Step-by-step guide

This walks one run from start to release. You talk to your assistant in plain words, for example *"Run the agentic-qe workflow for shop"*; the assistant calls `workflow_next` and `workflow_submit` until the workflow is complete, and stops at each form for you. Each step below names the skill it runs and the prompt you can run instead (in Claude Code, prompts are slash commands such as `/mcp__agentic-qe__qe-start shop`). `shop` is the run name used below: pick any short name.

What you do at each step:

- **Read** what the assistant wrote. The dashboard (step 3) is the easiest place to read it.
- **Answer the forms** the server shows. There are three kinds: a gate form (*Decision*: approve or reject, and *Your name*, recorded in the ledger), a consent form (*Yes, go ahead*) before files are written into your repository or tests are run, and the sign-off form. Declining any form changes nothing.
- **Follow the workflow**. Every submitted step names the next one. If you lose your place, ask *"Show the workflow status for shop"* (`workflow_status`).

### 1. Check the setup

Ask *"Run qe_doctor"*. It reports the Node version, the server version, the project folder, Git, the test runners it found and whether a run exists. If the project folder is wrong, set `QE_ROOT` (see [Configuration](#configuration)) or pass `root` to the tool.

### 2. Start the run: Gate 0 (Intake)

Ask *"Start an agentic-qe run called shop"*, or run the `qe-start` prompt with `shop`. The server scans the repository and decides the mode: **brownfield** for existing code, **greenfield** for a new project. The gate form shows the mode, the scope, the frameworks and every path the run will create. Approve to create `qe-output/shop/`.

### 3. Open the dashboard

Ask *"Open the agentic-qe dashboard"*. The assistant calls `qe_dashboard` and gives you a local link. Open it in your browser and keep it open: it updates live as the run moves. The overview shows the gates, the next action and any coverage gap that blocks the next gate. See [Dashboard](#dashboard).

### 4. Discover the repository

Ask *"Discover the repository"* (`qe-discover`). The assistant reads the code and the server saves `01-discovery/architecture`: languages, runners and every existing test file. Nothing is approved here.

### 5. Requirements: Gate 1

Ask *"Write the requirements"* (`qe-requirements`). Every requirement must quote the file and line it comes from: the server checks each quote against the repository and refuses the save if one is wrong. In a greenfield run, write user stories first (`qe-stories`). They also produce `test_cases.csv` and `jira_import.csv`.

Read the requirements in the dashboard, under **Gate 1** or **Requirements**. Then ask *"Approve gate 1"*. The server first runs the coverage check. If the check passes, it shows the gate form.

![Gate page](docs/images/dashboard-gate.png)

### 6. Plan: Gate 2

Ask *"Write the test plan"* (`qe-plan`). The plan splits the work into scenarios across unit, integration, API and UI levels, and each scenario names the requirements it covers. The coverage check refuses Gate 2 while a P0 or P1 requirement has no scenario, or a test level has neither scenarios nor a written reason for skipping it. Then ask *"Approve gate 2"*.

### 7. Design: Gate 3

Ask *"Design the test cases"* (`qe-design`), and `qe-data` if the cases need test data. Every case names its plan scenario and has four oracles.

Then get the two reviews, ideally each in a fresh conversation so the reviewer did not write the cases:

- run the `agent-confidence-reviewer` prompt: it scores each case against the repository on a 100-point rubric;
- run the `agent-coverage-auditor` prompt: it checks that each case really covers its scenario.

The assistant submits each review on the `design-review` step (action `qe_review_save`). A score of 100 is APPROVED, 70 to 99 is REVISE and below 70 is REJECT. Gate 3 blocks REJECT cases, cases without a review or audit, and cases changed after their review; REVISE does not block, as in the plugin, so read what the reviews flag before you approve. Then ask *"Approve gate 3"*.

![Test cases](docs/images/dashboard-cases.png)

### 8. Test code: Gate 4

Ask *"Generate the test code"* (`qe-generate`). Each test file carries the `CASE_ID` of the case it implements. The server shows a consent form listing every file it will write into your repository. It never overwrites an existing test. Run the two reviews again on the code (step 7), then ask *"Approve gate 4"*.

### 9. Run the tests

Ask *"Run the tests"* (`qe-execute`). The consent form shows the exact command, for example `vitest run`. The command runs without a shell, with a time limit. Results and screenshots go to `06-execution/`. If tests fail, ask *"Heal the failing tests"* (`qe-heal`). Healing fixes selectors, fixtures or mocks. The server refuses a healed file that has fewer assertions than before. A real bug stays a failure and appears under **Defects**.

### 10. Trace

Ask *"Build the traceability matrix"* (`qe-trace`). It links each requirement to its cases and their results, and flags P0 and P1 requirements without a test.

![Traceability](docs/images/dashboard-trace.png)

### 11. Sign off: Gate 5

Ask *"Sign off the release"* (`qe-sign`). The signer reads the overview and the verdict, then approves in the sign-off form. The server writes `09-release/signoff` with a SHA-256 integrity block over the run's documents. Download the whole run as a ZIP from the dashboard.

### Changing something later

- **Edit in the dashboard.** Open a document card, choose **Edit**, change the text and **Save** (or Ctrl/Cmd+S). If the document belongs to an approved gate, that gate and every later approved gate reopen. Approve them again, in order.
- **Edit with the assistant.** Saving through a tool reopens gates in the same way.
- **Tests changed by hand.** Run `qe-sync`. It maps tests that were added or changed by hand to designed cases.
- **A rejected gate** records the rejection in the ledger. Fix the documents, then ask to approve again.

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
  06-execution/     summary, evidence/ (screenshots)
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
npx -y github:sarveshtalele/agentic-qe-mcp dashboard /path/to/repo 4180
```

It is the plugin's dashboard, served on `127.0.0.1` for one run (the newest, or the `app` you name), and it refreshes live as files change:

- **Overview**: release verdict, KPIs, the next action, coverage gaps, the six gates and the pipeline.
- **Gates 0 to 5**: the saved gate report, a live gate report built from the current documents, and every document of the gate's phases.
- **Requirements, test cases, traceability, results, defects, evidence** and **activity** (the ledger merged with the progress log).
- **Edit and save** any run document from its card (Ctrl+S or Save). An edit to an approved gate's documents reopens it: approve it again: its gate step is current again in `workflow_next`. Run state, the ledger, gate reports, coverage and reviews are read-only. The page cannot approve anything.
- **Download ZIP** of the whole run, and a light, dark or automatic theme.

| Editing a document | Requirements | Activity |
|---|---|---|
| ![Editor](docs/images/dashboard-edit.png) | ![Requirements](docs/images/dashboard-requirements.png) | ![Activity](docs/images/dashboard-activity.png) |

The link carries an access key, kept in an HttpOnly cookie. Saving also needs a per-start token from the page. Requests for any other Host or Origin are refused. Do not share the link.

## Skills and their scripts

The server has the plugin's 26 skills: 15 command skills, one per lifecycle step (`qe-start` ... `qe-sign`, `qe-doctor`, `qe-panel`), and 11 capability skills (`analyzing-repositories`, `designing-test-cases`, `executing-tests`, and the rest). They are also served through the MCP skills extension. Each skill's scripts ship next to its `SKILL.md` as one bundled `.mjs` file. The server runs them, so the client needs no shell:

```text
skill_run {skill: "designing-test-cases", script: "check-confidence", args: ["qe-output/shop/04-design/confidence.json", "--kind", "design", "--source", "."]}
```

Scripts run with `node`, no shell, inside the repository, with a 120 s timeout. Scripts that may write files (`export-cases`, `check-confidence`, `collect-evidence`, `mcp-evidence`) ask the person first. They also run by hand with plain `node` on macOS, Windows and Linux.

The plugin scripts that read the plugin's own run layout are not shipped. The server does that work itself: `check-gate` is the `qe_gate_check` action (the workflow's gate steps), and the dashboard library is `qe_dashboard`. `npm run skills` copies the skills again from a plugin checkout (`PLUGIN_DIR`, default `..`); it keeps each skill's `skill.json`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Run in a terminal, the server prints its help and exits (older versions printed `running on stdio` and seemed to hang) | Expected. It is an MCP server: your client starts it and talks to it over stdin. Add it to a client ([Installation](#4-add-it-to-your-client-one-project-or-all-projects)) instead of running it by hand. |
| `'npx' is not recognized` or `command not found: npx` | Node.js is not installed, or the terminal was opened before the install. Install Node.js 22+ and open a new terminal. |
| `agentic-qe-mcp needs Node.js 22 or later` | Your client found an older Node. Update Node, or point the client's `command` at the full path of Node 22's `npx`. |
| `npm error code 128`, `Repository not found`, `Permission denied (publickey)` or a password prompt | Git cannot read the private repository. Run `gh auth login` and `gh auth setup-git`, then check with `git ls-remote https://github.com/sarveshtalele/agentic-qe-mcp.git`. |
| Windows: `spawn npx ENOENT`, or the client shows the server as failed | Use `cmd` as the command and `/c npx -y github:sarveshtalele/agentic-qe-mcp` as the arguments (see each client section). |
| The client times out on the first start | The first start downloads the package. Run `npx -y github:sarveshtalele/agentic-qe-mcp --version` once to fill the cache, or raise the start-up timeout (Codex: `startup_timeout_sec`). |
| `qe_tests_execute` times out | Raise the client's tool timeout to 900 s: Claude Code `"timeout": 900000` (ms), Codex `tool_timeout_sec = 900`, Antigravity `"timeoutSeconds": 900`. |
| A gate, consent or sign-off step never shows a form | The client does not support MCP elicitation forms, so the step waits for an answer that cannot come and nothing is approved. Use a client that shows them, such as Claude Code. |
| The tools work on the wrong folder | Set `QE_ROOT` to the repository (Claude Desktop, Antigravity, Codex), or pass `root` to the tool. Claude Code uses the project you opened. |
| The dashboard port is in use | It tries the next 10 ports. Pass `0` as the port, or set `AGENTIC_QE_MCP_DASHBOARD_PORT`. |
| `the ledger is not trusted` | A file under `qe-output/<app>/` that the server owns was changed by hand. Gate states are not verified until it is restored, for example from Git; the `qe_status` action shows where it breaks. |

Still stuck? Run `qe_doctor` from your client and open an [issue](https://github.com/sarveshtalele/agentic-qe-mcp/issues) with its output and your client, OS and Node version.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `QE_ROOT` | `CLAUDE_PROJECT_DIR`, then the working folder | Repository under test, when a tool gets no `root` |
| `AGENTIC_QE_MCP_SCOPE` | `project` | Where progress logs go: `user`, `project` or `local` |
| `AGENTIC_QE_MCP_DASHBOARD_PORT` | `4180` | First port the dashboard tries (then the next 10). `0` picks a free one |
| `AGENTIC_QE_MCP_EXTRA_DIR` | none | Absolute path of a folder with your own skills, hooks, workflows and agents ([docs/extending.md](docs/extending.md)) |
| `AGENTIC_QE_MCP_LEDGER_KEY` | none | Adds an HMAC to every ledger entry. Keep the key outside the repository |

## Rules and guardrails

The rules are enforced by code. They do not depend on the model following instructions. Full list: [docs/security.md](docs/security.md).

- **People decide.** Gates, test-file writes and test runs need a person's answer in a form. Declining changes nothing.
- **Evidence or refusal.** Requirements must quote the repository, and reviews must cite `path:line` lines that exist. Tests must name their designed case ids.
- **Contained.** Paths stay inside the root, with no symlinks. Existing tests are never overwritten. Runners come from an allowlist and run without a shell, with a timeout.
- **Limits.** Arguments up to 4 MB per call, 120 calls per tool per minute and 50 files per save. Secrets are refused in any document, including dashboard edits.
- **Audit.** The ledger is a hash chain, with an optional HMAC. Fingerprints reopen edited gates. Every call is in the run's progress log. Every dashboard edit is a ledger entry. The release has an integrity block.

The server cannot prove that a review came from an independent reviewer. The plugin could, through a Claude Code hook. Run the `agent-confidence-reviewer` and `agent-coverage-auditor` prompts in a fresh context.

## Repository layout

```text
src/
  index.ts            stdio entry point; `dashboard` mode
  server.ts           registers the 8 tools, prompts, resources and skills
  dashboard.ts        the live dashboard server (API, editing, ZIP, live updates)
  tools/workflow.ts   skill_run, skill_list and the workflow_* tools
  tools/              the 18 actions: lifecycle, analysis, build (+ common guards and audit)
  engine/             actions registry, skill/hook/workflow loaders, script runner, run state and ledger, gates, coverage, progress logs
  vendor/             modules copied from the plugin (layout, confidence, JUnit, dashboard UI, trace model)
build/                compiled server, committed so npx needs no build (CI checks it)
skills/               26 skills: SKILL.md and bundled scripts from the plugin (npm run skills), skill.json by hand
agents/               the 9 agents (become agent-<name> prompts)
hooks/                hooks.json and hook modules (no-secrets, ledger)
workflows/            qe-lifecycle.json
examples/extra/       an example extra folder: a skill with scripts, a hook and a workflow (docs/extending.md)
scripts/              tools-doc, sync-skills, pack-mcpb, call (run one tool from the shell)
test/                 node:test suites (stdio, progress, portability, package) and Playwright (dashboard)
specs/                the specification and the plugin-to-server mapping
docs/                 architecture, security, extending guide, generated tool reference
.github/workflows/    CI on macOS, Windows and Linux; release with the .mcpb attached
```

## Development

```bash
npm ci
```

```bash
npm test
```

```bash
npm run test:e2e
```

- `npm test` builds the server, then runs the node:test suites (21 tests named after the spec ids).
- `npm run test:e2e` runs the dashboard tests in Playwright (Chromium). It needs a free local port.
- `npm run docs` regenerates [docs/tools.md](docs/tools.md) from the built server.
- `npm run skills` copies the skills from a plugin checkout and bundles their scripts.
- `npm run pack:mcpb` builds `dist/agentic-qe.mcpb` for Claude Desktop.
- `npm run check:build` fails when the committed `build/` does not match the sources. Commit `build/` with every source change.

A release: bump the version in `package.json` and `src/engine/workspace.ts`, add a `CHANGELOG.md` entry, then push a `v<version>` tag. The release workflow attaches the `.mcpb`.

The code follows [specs/SPEC.md](specs/SPEC.md). Change the spec first, then the code and the tests that name the spec id.

## Documentation

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Context, components, lifecycle, gate approval sequence, data layout, dashboard, install scopes |
| [docs/security.md](docs/security.md) | Rules and guardrails, run limits, audit, rules for the model |
| [docs/extending.md](docs/extending.md) | Step-by-step: add a skill, run it, add hooks and workflows, change the shipped ones, add an action |
| [docs/tools.md](docs/tools.md) | Every tool, action, skill, prompt and resource (generated) |
| [specs/SPEC.md](specs/SPEC.md) | The specification, requirement by requirement |
| [specs/mapping.md](specs/mapping.md) | How each plugin command, hook, agent and skill maps to the server |
| [CHANGELOG.md](CHANGELOG.md) | Changes per version |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Set up, work on and release the server |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability |
| [progress.md](progress.md) | Build log |
