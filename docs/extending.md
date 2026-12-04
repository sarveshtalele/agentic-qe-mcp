<!--
  doc: How to add and change skills, hooks, workflows and agents in the agentic-qe MCP server
  created_at: 2026-12-04 IST
  created_by: Claude (agentic-qe repository session), for agentic-qe-mcp 0.3.0
-->
# Add and change skills in the MCP server

This guide shows, step by step, how to add your own skill to the agentic-qe MCP server, run it, and change the skills, hooks and workflows the server ships with. Most changes need no code: skills, hooks, workflows and agents are files the server reads when it starts.

A complete, working example is in [examples/extra/](../examples/extra/). It has one skill (`todo-scan`), one hook and one workflow. Every step below uses it.

## What you can change, and how

| You want to | You write | Code change? |
|---|---|---|
| Give the model new instructions for a task | A skill: `SKILL.md` | No |
| Let the server run a script for you | A skill script: `scripts/<name>.mjs` | No |
| Let a skill save lifecycle results (plan, cases, tests ...) | `skill.json` naming one of the 18 existing actions | No |
| Allow or refuse calls by a rule | A hook: `hooks/hooks.json` and a `.mjs` module | No |
| Run steps in a fixed order | A workflow: `workflows/<name>.json` | No |
| Add a reviewer or helper persona | An agent: `agents/<name>.md` | No |
| Change a shipped skill, hook or workflow | A file with the same name in your folder | No |
| Add a new kind of saved result with its own checks | A new action in `src/tools/` | Yes ([step 9](#9-add-a-new-action-code-change)) |

## How the server finds your files

The server reads its own `skills/`, `agents/`, `hooks/` and `workflows/` folders first. Then, only if `AGENTIC_QE_MCP_EXTRA_DIR` is set, it reads the same four folders from that directory. Your folder has this layout:

```text
my-qe-extras/
  skills/<skill-name>/SKILL.md            instructions for the model (required)
  skills/<skill-name>/skill.json          actions it may run, scripts that only read (optional)
  skills/<skill-name>/scripts/<name>.mjs  scripts the server runs with node (optional)
  skills/<skill-name>/references/         extra reading for the model (optional)
  hooks/hooks.json                        which hook modules run on which event
  hooks/<name>.mjs                        a hook module
  workflows/<name>.json                   ordered steps
  agents/<name>.md                        becomes the agent-<name> prompt
```

Rules:

- A skill, workflow or agent in your folder with the same name as a shipped one replaces it.
- Your hooks run in addition to the shipped hooks; they do not replace them.
- The server checks every file when it starts. A broken file stops the server with a message naming the file. Mistakes show up at once, not in the middle of a run.

## 1. Create your folder

Create the folder anywhere outside `node_modules`. It can live in the repository under test, so the team shares it through Git:

```bash
mkdir -p qe-extras/skills qe-extras/hooks qe-extras/workflows qe-extras/agents
```

To start from the example, copy [examples/extra/](../examples/extra/) from this repository into it.

## 2. Point the server at the folder

Set `AGENTIC_QE_MCP_EXTRA_DIR` to the folder's absolute path in the server's environment, then restart the server (in most clients: restart the client, or reconnect the server).

Claude Code, shared with the project (writes `.mcp.json`):

```bash
claude mcp add --scope project --env AGENTIC_QE_MCP_SCOPE=project --env AGENTIC_QE_MCP_EXTRA_DIR=/ABS/PATH/to/qe-extras --transport stdio agentic-qe -- npx -y github:sarveshtalele/agentic-qe-mcp
```

If the server is already added, remove it first (`claude mcp remove agentic-qe --scope project`), or edit `.mcp.json` by hand:

```json
{
  "mcpServers": {
    "agentic-qe": {
      "command": "npx",
      "args": ["-y", "github:sarveshtalele/agentic-qe-mcp"],
      "env": { "AGENTIC_QE_MCP_SCOPE": "project", "AGENTIC_QE_MCP_EXTRA_DIR": "/ABS/PATH/to/qe-extras" }
    }
  }
}
```

Codex (`.codex/config.toml` or `~/.codex/config.toml`):

```toml
[mcp_servers.agentic-qe]
command = "npx"
args = ["-y", "github:sarveshtalele/agentic-qe-mcp"]
env = { QE_ROOT = "/ABS/PATH/to/the/repo", AGENTIC_QE_MCP_EXTRA_DIR = "/ABS/PATH/to/qe-extras" }
```

VS Code, Antigravity and other clients: add `AGENTIC_QE_MCP_EXTRA_DIR` to the `env` object of the server's entry. On Windows write the path with forward slashes (`C:/Users/you/repo/qe-extras`).

Check that the server loaded the folder: ask the model to call `skill_list`. Your skills are listed with the shipped ones; in the tool's structured result they have `source: "extra"`.

## 3. Write the skill

A skill is a folder whose name is the skill's name (lowercase letters, digits and dashes).

### 3.1 `SKILL.md`: the instructions

The file starts with frontmatter. `name` must match the folder; `description` says what the skill does and when to use it, because the model reads it in `skill_list` to choose a skill.

```markdown
---
name: todo-scan
description: "Lists TODO and FIXME comments in the repository's source files. Use before planning tests, to see the gaps the code itself admits."
---

# todo-scan

## What it does

1. Run the `scan` script (skill_run with script `scan` and args `["src"]`). It prints JSON and writes nothing.
2. To keep the list with the run, run the `save` script with args `["<app-name>", "src"]`. The server asks the person first.
3. Read the items and name each one that touches a requirement in the plan.
```

Write the steps as instructions to the model. `<app-name>` is replaced with the run's app name when the skill is shown. Refer to scripts as "skill_run with script X and args Y", not as shell commands: through the MCP server the model has no shell.

### 3.2 `scripts/<name>.mjs`: work the server runs

A script is a Node.js ES module. The server runs it like this:

- with the server's own `node`, without a shell;
- in the repository root (the working folder is the repository);
- with a 120-second timeout and 5 MB of output;
- with only `PATH`, `SYSTEMROOT` and `QE_ROOT` in its environment (no tokens or other variables reach it);
- with arguments that must stay inside the repository (`../outside` is refused).

Print the result to stdout. If the output is JSON, the server returns it parsed as well as text. Exit with a non-zero code on failure. Use only Node's built-in modules, or bundle dependencies into the file: the server does not install anything.

```js
// scripts/scan.mjs: prints TODO/FIXME comments as JSON; writes nothing.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function scan(dir) { /* ... see examples/extra ... */ }

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(scan(process.argv[2] ?? "src"), null, 2));
```

### 3.3 `skill.json`: actions and read-only scripts

```json
{ "readOnlyScripts": ["scan"] }
```

- `readOnlyScripts`: scripts that only read. They run without asking. **Every other script asks the person for consent before it runs**, because it may write files. List a script here only if it never writes.
- `actions`: lifecycle actions the skill may run, for example `["qe_plan_save"]`. They must be among the 18 actions in [tools.md](tools.md); the server refuses to start on an unknown name. A skill with actions is a *command* skill and also becomes a prompt of the same name; a skill without actions is a *capability* skill.

`skill.json` is optional. Without it, the skill has no actions and every script asks for consent.

### 3.4 Restart and check

Restart the server, then ask the model:

> Call skill_list and show me the todo-scan skill.

You should see `todo-scan [capability] scripts: save, scan`. If the server did not start, its error names the file and the problem (for example `skills/todo-scan/skill.json names unknown actions: qe_foo`).

## 4. Run the skill

`skill_run` has three forms. You can ask the model in plain words; it picks the form.

| Form | Arguments | What happens |
|---|---|---|
| Read the instructions | `{skill}` | Returns the skill's text, its actions with their input schema, and its scripts |
| Run a script | `{skill, script, args}` | The server runs the script and returns its output |
| Run an action | `{skill, app, input}` (plus `action` if the skill has several) | Checks the input, runs the action's checks and gates, saves the result |

Examples:

```text
skill_run {skill: "todo-scan"}
skill_run {skill: "todo-scan", script: "scan", args: ["src"]}
skill_run {skill: "todo-scan", script: "save", args: ["shop", "src"]}         asks the person first
skill_run {skill: "qe-plan", app: "shop", input: { ...the plan... }}          a command skill's action
```

What you ask in chat:

> Use the todo-scan skill on src and tell me which TODOs need tests.

The model reads the skill with `skill_run {skill}`, runs `scan`, and follows the skill's steps. When a script that writes runs, your client shows the server's consent form; nothing is written until you accept.

Every call is recorded in the run's progress log, and once Gate 0 is approved, in its ledger.

## 5. Add a hook

A hook runs before or after a call and can refuse it. Events:

| Event | When | Can refuse |
|---|---|---|
| `step.before` | before a skill action or workflow step | yes |
| `step.after` | after it | no |
| `script.before` | before a skill script | yes |
| `script.after` | after it | no |

1. Write the module. Its default export gets the event: `event`, `root`, `app`, `workflow`, `step`, `skill`, `action` or `script`, `args`, and after the call `ok` and `message`. It also gets two helpers: `findSecret(text)` and `ledger(detail)`, which adds an entry to the run's ledger. Return `{ deny: "reason" }` from a `.before` hook to stop the call.

   ```js
   // hooks/only-src.mjs: the todo-scan skill may only scan folders under src/.
   export default function onlySrc(e) {
     if (e.skill !== "todo-scan") return undefined;
     const folder = e.script === "save" ? e.args?.[1] : e.args?.[0];
     if (folder && folder !== "src" && !String(folder).startsWith("src/")) return { deny: `todo-scan scans src/ only, not ${folder}` };
     return undefined;
   }
   ```

2. List it in `hooks/hooks.json`. The module path is relative to `hooks.json` and must stay inside the `hooks/` folder:

   ```json
   { "hooks": { "script.before": [{ "module": "./only-src.mjs" }] } }
   ```

3. Restart the server. Hooks load once, at start.

4. Check: `skill_run {skill: "todo-scan", script: "scan", args: ["test"]}` now returns `Refused: hook: ./only-src.mjs: todo-scan scans src/ only, not test`.

A `.before` hook that throws also refuses the call (it fails closed). An `.after` hook that throws is logged and ignored.

## 6. Add a workflow

A workflow runs steps in a fixed order. The server, not the model, decides which step is current, and refuses any other.

1. Write `workflows/<name>.json`:

   ```json
   {
     "name": "todo-check",
     "description": "Save the TODO report, then approve Gate 1. Needs a run started with the qe-start skill.",
     "steps": [
       { "id": "todos", "title": "Save the TODO report", "skill": "todo-scan", "script": "save", "scriptArgs": ["{app}", "src"], "done": { "doc": "app.todo-report" } },
       { "id": "requirements-gate", "title": "Approve the requirements", "gate": 1 }
     ]
   }
   ```

2. Choose each step's kind:

   | Kind | Fields | What the server does |
   |---|---|---|
   | Action | `id`, `skill`, `action` (or `actions`), `done`, optional `args`, `agents`, `auto`, `when` | Returns the skill's instructions and input schema; the model sends its work with `workflow_submit`. With `"auto": true` the server runs it with no input |
   | Gate | `id`, `gate` (1 to 4) | Runs the gate's coverage check, then asks the person in a form |
   | Script | `id`, `skill`, `script`, `scriptArgs`, `done` | Runs the skill's script; `{app}` in `scriptArgs` becomes the app name |

3. Say when each step is done. `done` is read from files on disk, so an edit that reopens a gate makes its step current again:

   | `done` | Done when |
   |---|---|
   | `{"gate": n}` | Gate n is approved |
   | `{"doc": "phase.name"}` | `qe-output/<app>/<phase folder>/<name>.json` exists. Phase `app` is `qe-output/<app>/` itself; the others are the lifecycle phases `intake`, `discovery`, `requirements`, `plan`, `design`, `generation`, `execution`, `healing`, `traceability` and `release` (folders `00-intake` to `09-release`). A file in a gate's phase folder is covered by that gate: editing it reopens the gate |
   | `{"docs": ["phase.name", ...]}` | All of them exist |
   | `{"executionPassed": true}` | The last test run passed |
   | `{"reviewed": "design"}` or `"code"` | Every due case has a current confidence review and audit |

   `when` skips a step unless it applies: `{"mode": "greenfield"}` or `{"executionFailed": true}`.

4. Restart the server and check with `workflow_list`.

5. Run it. Ask the model to drive it, or call the tools yourself:

   ```text
   workflow_status {app: "shop", workflow: "todo-check"}    every step: done, current, pending or skipped
   workflow_next   {app: "shop", workflow: "todo-check"}    runs the current step, or describes it
   workflow_submit {app: "shop", workflow: "todo-check", step: "<id>", input: {...}}   for action steps
   ```

   Repeat `workflow_next` until it says `Workflow todo-check is complete.` Each result ends with a `Workflow:` line naming the next step.

`workflow` defaults to `qe-lifecycle`, the shipped 17-step lifecycle.

## 7. Add an agent

An agent is a persona the model can take on, for example a second reviewer. Write `agents/<name>.md` with frontmatter (`name`, `description`) and the persona's instructions. The server serves it as the prompt `agent-<name>`. A workflow action step can name agents with `"agents": ["<name>"]`, and the step's instructions then tell the model to use them.

## 8. Change a shipped skill, hook or workflow

Do not edit the files inside the installed package: `npx` replaces them on the next update. Override them from your folder instead.

**A skill.** Copy the shipped skill's folder into your `skills/` with the same name, then edit the copy. Your copy replaces the shipped one, including its scripts and `skill.json`. To see the shipped files, open [skills/](../skills/) in this repository, or run `skill_run {skill: "<name>"}`.

For example, with a clone of this repository next to your project:

```bash
cp -R agentic-qe-mcp/skills/planning-tests qe-extras/skills/planning-tests
```

Keep `name` in the frontmatter unchanged.

**The lifecycle workflow.** Copy [workflows/qe-lifecycle.json](../workflows/qe-lifecycle.json) into your `workflows/` and edit it. For example, to add the TODO report before planning, insert this step before the `plan` step:

```json
{ "id": "todos", "title": "Save the TODO report", "skill": "todo-scan", "script": "save", "scriptArgs": ["{app}", "src"], "done": { "doc": "app.todo-report" } }
```

Keep the gate steps: the gates protect the run, and the actions still refuse to run out of order even if a workflow leaves a gate out.

**A hook.** Shipped hooks (`no-secrets`, `ledger`) cannot be removed from your folder; your hooks run after them. To add a rule, add a hook (step 5).

**For contributors to this repository.** The shipped skills come from the agentic-qe plugin. Change them in the plugin, then copy them again with `PLUGIN_DIR=<plugin checkout> npm run skills`; that keeps each skill's `skill.json`. Hooks and workflows are edited here directly. After any change run `npm test` and `npm run docs`.

## 9. Add a new action (code change)

An action is a lifecycle step the server checks and saves itself (`qe_plan_save`, `qe_tests_execute` ...). Add one when a skill needs to save a new kind of result with checks the server enforces. This changes the server, so it is done in a clone of this repository.

1. Write the requirement in [specs/SPEC.md](../specs/SPEC.md) with a new `SPEC-NNN` id.
2. Register the action in the right file under `src/tools/` (`lifecycle.ts`, `analysis.ts` or `build.ts`), the same way as the existing ones:

   ```ts
   server.registerTool("qe_todo_save", {
     title: "Save the TODO report",
     description: "Checks each item points at a real file and line, then writes 01-discovery/todos.json/.md.",
     inputSchema: z.object({ app: appArg, root: rootArg, items: z.array(z.object({ file: z.string(), line: z.number().int(), text: z.string() })) }),
     outputSchema: ToolOut, annotations: WRITE
   }, guarded("qe_todo_save", async ({ app, root: r, items }) => {
     const root = resolveRoot(r); checkApp(app); requireGate(root, app, 0, "qe_todo_save");
     // check the input against the repository, then save
     const p = writeDoc(ctxOf(root, app), "discovery", "todos", { items }, `# TODOs: ${app}\n\n${items.length} items`);
     return done({ ok: true, app, message: `${items.length} TODOs saved.`, files: [p.json, p.md], next: "qe_requirements_save" });
   }));
   ```

   `guarded` adds the run limits, the refusals and the progress log; `writeDoc` writes JSON and Markdown with the metadata header; forms for the person go through `ask`, as in the existing actions. The action registry ([src/engine/actions.ts](../src/engine/actions.ts)) picks it up with no other change.
3. Name it in a skill's `skill.json`: `{"actions": ["qe_todo_save"]}`.
4. Add a test under `test/` that names the SPEC id.
5. Build and check:

   ```bash
   npm run build
   ```
   ```bash
   npm test
   ```
   ```bash
   npm run docs
   ```

   `npm run docs` regenerates [tools.md](tools.md). Commit `build/` with the source change.

## 10. Troubleshooting

| What you see | Cause and fix |
|---|---|
| The server does not start; the error names a file | That file is broken: invalid JSON, an unknown action in `skill.json`, a workflow step without `done`, an unknown hook event, a hook module outside `hooks/`. Fix the file and restart |
| Your skill is not in `skill_list` | `AGENTIC_QE_MCP_EXTRA_DIR` is not set in the server's environment, is not an absolute path, or the folder has no `skills/<name>/SKILL.md`. Restart the server after changing the config |
| A new hook does not run | Hooks load once at start: restart the server. Check the event name and that the skill name in your condition matches |
| `skill <name> has no script <x>` | Scripts must be `.mjs` files directly in `scripts/` |
| A script cannot find a variable or token | Scripts get only `PATH`, `SYSTEMROOT` and `QE_ROOT`. Pass a file path as an argument instead |
| A script asks for consent every time | It is not listed in `readOnlyScripts`. Add it only if it never writes |
| `paths must stay inside the repository` | An argument points outside the repository root |
| `not the current step` | `workflow_submit` was sent for a step that is not current. `workflow_status` shows the current step |
| A workflow step stays current after its script ran | Its `done` file was not written where `done` expects it. Check the phase and name in `{"doc": "phase.name"}` |
| Your skill is missing from the MCP skills extension (`skill://` resources) | The extension serves the package's skills only. `skill_list` and `skill_run` include yours |

## Checklist

- [ ] Folder with `skills/`, and `hooks/`, `workflows/`, `agents/` as needed
- [ ] `AGENTIC_QE_MCP_EXTRA_DIR` set to its absolute path; server restarted
- [ ] `SKILL.md` frontmatter `name` equals the folder name; `description` says when to use it
- [ ] Scripts are `.mjs`, use built-in modules, print to stdout, exit non-zero on failure
- [ ] Only scripts that never write are in `readOnlyScripts`
- [ ] `skill_list` shows the skill
- [ ] `skill_run {skill}` shows the instructions; each script runs
- [ ] Hooks refuse what they should (try one call that must be refused)
- [ ] `workflow_list` shows the workflow; `workflow_next` runs it to `complete`
