<!--
  doc: agentic-qe-mcp architecture
  created_at: 2026-12-03 22:38 IST
  created_by: Claude (agentic-qe repository session)
-->
# Architecture

agentic-qe-mcp is a local MCP server. It runs the agentic-qe test engineering lifecycle on one repository at a time.

The work is split in two:
- **The client's model** (Claude Code, Codex, VS Code) writes the content: requirements, plan, cases, test code and reviews.
- **The server** checks that content by code, saves it as JSON and Markdown, keeps the gates and the ledger, runs the tests, and serves the dashboard.

The server never calls a model. A person approves each gate through a form in the client, never through a tool argument.

The specification is [specs/SPEC.md](../specs/SPEC.md). The plugin-to-server mapping is [specs/mapping.md](../specs/mapping.md).

## 1. System context

```mermaid
flowchart LR
  person([Person: QE lead, signer])
  subgraph client[MCP client: Claude Code / Codex / VS Code]
    model[Model]
    forms[Elicitation forms]
  end
  subgraph server[agentic-qe-mcp, stdio]
    tools[8 tools: workflow_*, skill_*,<br/>qe_doctor, qe_dashboard]
    engine[Engine: 18 actions, hooks,<br/>script runner, workflow state]
    data[(skills/ agents/ hooks/ workflows/<br/>+ AGENTIC_QE_MCP_EXTRA_DIR)]
    prompts[24 prompts]
    res[Resources qe://]
    dash[Dashboard 127.0.0.1]
  end
  repo[(Repository under test)]
  out[(qe-output/&lt;app&gt;/ JSON + MD, ledger)]
  logs[(Progress logs, by install scope)]
  runner[[Test runner: node --test, vitest, jest, playwright, pytest, maven, gradle, dotnet]]

  person -- chat --> model
  person -- approve / consent --> forms
  model -- tools/call, prompts/get --> server
  forms -- input responses --> server
  data --> engine
  tools --> engine
  engine -- read only --> repo
  engine -- test files, after consent --> repo
  engine -- skill scripts: node, no shell --> repo
  engine --> out
  engine --> logs
  engine -- spawn, no shell --> runner
  runner -- JUnit / TRX in results/ --> engine
  dash -- reads --> out
  dash -- reads --> logs
  person -- browser --> dash
```

## 2. Components

```mermaid
flowchart TB
  index[src/index.ts<br/>stdio entry, dashboard CLI] --> serverts[src/server.ts<br/>one McpServer per connection]
  serverts --> wft[tools/workflow.ts<br/>skill_list, skill_run, workflow_list,<br/>workflow_status, workflow_next, workflow_submit]
  wft --> acts[engine/actions.ts<br/>registry of the 18 actions]
  wft --> skl[engine/skills.ts<br/>skill loader, script runner]
  wft --> hk[engine/hooks.ts<br/>hooks.json, dispatch, fail closed]
  wft --> wfl[engine/workflow.ts<br/>steps, done from disk, current step]
  acts --> lifecycle[tools/lifecycle.ts<br/>qe_start, qe_discover, qe_gate_check,<br/>qe_gate_approve, qe_status, qe_doctor]
  acts --> analysis[tools/analysis.ts<br/>stories, requirements, plan,<br/>design, data, review]
  acts --> build[tools/build.ts<br/>tests_save, tests_execute, heal,<br/>trace, sync, sign]
  serverts --> dashts[dashboard.ts<br/>qe_dashboard, HTTP + SSE]
  serverts --> promptsts[prompts.ts<br/>qe-* from skills/, agent-* from agents/]
  serverts --> rests[resources.ts<br/>qe://app/...]
  serverts --> sk[SDK skills extension<br/>skills/]
  lifecycle & analysis & build & dashts --> common[tools/common.ts<br/>output schema, guarded: limits + audit,<br/>ask: elicitation]
  common --> engine
  subgraph engine[engine/]
    ws[workspace.ts<br/>root, containment, writeDoc JSON+MD, secrets]
    st[state.ts<br/>run.json, ledger hash chain,<br/>fingerprints, gate state]
    cov[coverage.ts<br/>coverage map, gate checks]
    gt[gates.ts<br/>gate report + ledger entry]
    pr[progress.ts<br/>per-run JSONL by scope]
  end
  engine --> vendor[vendor/ from the plugin<br/>layout, confidence rubric, inventory,<br/>parse-junit, scan-repo]
```

`engine/actions.ts` builds the action registry by handing `registerLifecycle`, `registerAnalysis` and `registerBuild` a recorder instead of the MCP server, so the 18 actions keep the code, schemas and checks they had as tools in 0.2. They are reached only through `skill_run` and workflow steps, which run the step hooks around them.

### Workflow engine

```mermaid
sequenceDiagram
  participant M as Model
  participant W as workflow_next / submit
  participant D as Disk (qe-output, ledger)
  participant H as Hooks
  participant A as Action
  participant P as Person (form)
  M->>W: workflow_next {app}
  W->>D: which steps are done? (gates, docs, last result)
  alt gate step
    W->>A: qe_gate_approve (coverage check)
    A->>P: approve or reject?
  else action step the model writes
    W-->>M: instructions, agents, input schema
    M->>W: workflow_submit {app, step, input}
    W->>W: refuse if step is not current
    W->>H: step.before (may deny)
    W->>A: run (checks, saves JSON + MD)
    W->>H: step.after (ledger hook)
    W-->>M: result + next step
  else script step
    W->>H: script.before (no-secrets)
    W->>D: node script.mjs (no shell, in the repository)
    W->>H: script.after
  end
```

Nothing about workflow progress is stored. Each call reads it from what is on disk, so an edit that reopens a gate makes that gate's step current again, and a failed run makes the `heal` step apply.

The `vendor/` files are copied from the plugin; their headers list what changed (imports, MCP wording, a dashboard fix). The rubric, the test inventory and the JUnit parser are therefore the same code the plugin runs.

## 3. Lifecycle and gates

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Intake: qe_start
  Intake --> Discovery: Gate 0 approved
  Discovery --> Requirements: qe_discover
  Requirements --> Plan: Gate 1 approved
  Plan --> Design: Gate 2 approved
  Design --> Generation: Gate 3 approved (reviews COVER, no REJECT)
  Generation --> Execution: Gate 4 approved (code reviews)
  Execution --> Healing: failures
  Healing --> Execution: healed tests
  Execution --> Traceability: qe_trace
  Traceability --> Released: Gate 5 signed (qe_sign)
  Released --> [*]
```

Each phase tool refuses until the gate before it is approved and unchanged. If an approved gate's documents change, the stored fingerprint no longer matches. The gate then shows `CHANGED`, and the next phase is blocked until the person approves it again.

| Gate | Approved by | The check needs |
|---|---|---|
| 0 Intake | `qe_start` form | nothing (the person sees mode, scope, frameworks and every path it creates) |
| 1 Requirements | `qe_gate_approve` | requirements, each with evidence found in the repository or a saved story |
| 2 Plan | `qe_gate_approve` | valid unique `SC-` ids, a level for each, a written reason for any missing level, every P0/P1 requirement planned |
| 3 Design | `qe_gate_approve` | a case for every scenario, a design review for each case (no REJECT), an audit that says COVERS |
| 4 Generate | `qe_gate_approve` | a test file with `CASE_ID` for every case, a code review and code audit for each |
| 5 Release | `qe_sign` form | a result for every case, no failure, a traceability matrix with every P0/P1 requirement covered |

## 4. How a gate is approved (2026-07-28 `input_required`)

```mermaid
sequenceDiagram
  autonumber
  participant M as Client model
  participant C as Client (Claude Code)
  participant P as Person
  participant S as agentic-qe-mcp
  participant D as qe-output/ + ledger
  M->>C: call qe_gate_approve {app, gate: 2}
  C->>S: tools/call
  S->>D: build coverage map, run gate 2 check
  S-->>C: input_required: elicit {decision, approver}
  C->>P: form: the check, the gaps, "Approve Gate 2?"
  P-->>C: approve, "Priya"
  C->>S: tools/call again, with inputResponses
  S->>D: gate-2-report.json + .md
  S->>D: ledger entry: hash chain + fingerprint
  S->>D: progress log line
  S-->>C: {ok: true, files, next}
  C-->>M: result
```

The handler runs again on the retry. Nothing before the approval check writes anything. On a 2025-era connection the SDK sends a real `elicitation/create` request instead of `input_required`. Both eras are tested.

## 5. Data on disk

```text
<repository>/
  qe-output/<app>/
    run.json                 mode, scope, frameworks, run_id
    ledger.jsonl             hash-chained gate decisions and run events
    coverage-map.json|.md    rebuilt at every check
    status.json|.md
    00-intake/ ... 09-release/   each document as <name>.json + <name>.md, gate-N-report.json|.md
  .agentic-qe-mcp/runs/<app>-<runId>.progress.jsonl        project scope (default)
  .agentic-qe-mcp/local/runs/...                           local scope (gitignored)
  results/*.xml              JUnit / TRX written by the runner
~/.agentic-qe-mcp/runs/<repo>-<hash>/...                   user scope
```

Every JSON document starts with `_meta`: `doc_id`, `created_at`, `created_by`, `mode`, `source_commit`, `app` and `phase`. Its Markdown twin carries the same block as an HTML comment.

## 6. Dashboard

```mermaid
sequenceDiagram
  participant M as Client model
  participant S as agentic-qe-mcp
  participant B as Browser
  participant F as qe-output/ and progress logs
  M->>S: qe_dashboard
  S-->>M: link http://127.0.0.1:PORT/?key=...
  B->>S: GET /?key=... (Host checked)
  S-->>B: 303, HttpOnly SameSite=Strict cookie
  B->>S: GET /api/state?app=, GET /api/events (SSE)
  F-->>S: fs.watch change
  S-->>B: event: change
  B->>S: GET /api/state (re-render, no reload)
```

![Dashboard](images/dashboard.png)

## 7. Install scopes and where things go

```mermaid
flowchart LR
  subgraph cc[Claude Code, highest precedence first]
    L[local: ~/.claude.json, this project only] --> Pj[project: .mcp.json, shared in git] --> U[user: ~/.claude.json, all projects]
  end
  L -- AGENTIC_QE_MCP_SCOPE=local --> l1[(repo/.agentic-qe-mcp/local/runs)]
  Pj -- AGENTIC_QE_MCP_SCOPE=project --> p1[(repo/.agentic-qe-mcp/runs)]
  U -- AGENTIC_QE_MCP_SCOPE=user --> u1[(~/.agentic-qe-mcp/runs/repo-hash)]
```

Claude Code uses one definition of a server name, from the highest-precedence scope; it does not merge scopes. The `AGENTIC_QE_MCP_SCOPE` value in that definition decides where progress logs go. The QE documents always go in `qe-output/` in the repository.

## 8. Limits of the design

- Reviewer independence cannot be proven over MCP. The plugin captured it from Claude Code's SubagentStop hook. The server records `_capture.via = "mcp"` and the reviewer the caller names. Run the reviewer prompts in a subagent with a fresh context.
- Gate forms need a client that supports elicitation. Without it, gate and consent steps cannot be answered and no gate can be approved.
- The ledger shows tampering but cannot stop someone with write access from rewriting the whole chain. Set `AGENTIC_QE_MCP_LEDGER_KEY` to add an HMAC that needs the key.
