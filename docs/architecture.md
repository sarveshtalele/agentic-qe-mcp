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
    tools[19 tools]
    prompts[23 prompts]
    skills[11 skills]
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
  tools -- read only --> repo
  tools -- test files, after consent --> repo
  tools --> out
  tools --> logs
  tools -- spawn, no shell --> runner
  runner -- JUnit / TRX in results/ --> tools
  dash -- reads --> out
  dash -- reads --> logs
  person -- browser --> dash
```

## 2. Components

```mermaid
flowchart TB
  index[src/index.ts<br/>stdio entry, dashboard CLI] --> serverts[src/server.ts<br/>one McpServer per connection]
  serverts --> lifecycle[tools/lifecycle.ts<br/>qe_start, qe_discover, qe_gate_check,<br/>qe_gate_approve, qe_status, qe_doctor]
  serverts --> analysis[tools/analysis.ts<br/>stories, requirements, plan,<br/>design, data, review]
  serverts --> build[tools/build.ts<br/>tests_save, tests_execute, heal,<br/>trace, sync, sign]
  serverts --> dashts[dashboard.ts<br/>qe_dashboard, HTTP + SSE]
  serverts --> promptsts[prompts.ts<br/>agent-* and qe-* from assets/]
  serverts --> rests[resources.ts<br/>qe://app/...]
  serverts --> sk[SDK skills extension<br/>assets/skills]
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

The `vendor/` files are copied from the plugin with only their imports changed. The rubric, the test inventory and the JUnit parser are therefore the same code the plugin runs.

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
- Gate forms need a client that supports elicitation. Without it, the gate tools are refused and no gate can be approved.
- The ledger shows tampering but cannot stop someone with write access from rewriting the whole chain. Set `AGENTIC_QE_MCP_LEDGER_KEY` to add an HMAC that needs the key.
