<!--
  doc: agentic-qe-mcp changelog
  created_at: 2026-12-04 IST
  created_by: Claude (agentic-qe repository session)
-->
# Changelog

## 0.3.0 (2026-12-04)

The server is now an engine that runs skills as a deterministic workflow. Skills, agents, hooks and workflows are files.

- **8 generic tools replace the 19 phase tools**: `workflow_next`, `workflow_submit`, `workflow_status`, `workflow_list`, `skill_run`, `skill_list`, plus `qe_doctor` and `qe_dashboard`. The 18 lifecycle actions keep their names, schemas and checks and run through `skill_run` or a workflow step. Clients that allowed or blocked the old tool names need their settings updated (README).
- **Workflows**: `workflows/qe-lifecycle.json` is the plugin's lifecycle as 17 steps. The server picks the current step from what is on disk and refuses any other; gate steps ask the person; a failed run makes the heal step apply.
- **Skills**: the plugin's 15 command skills (`qe-start` ... `qe-sign`) join the 11 capability skills, each with a `skill.json` naming its actions and read-only scripts. The server runs skill scripts itself (no shell, 120 s, inside the repository); scripts that may write ask the person first.
- **Hooks**: `hooks/hooks.json` with `step.before/after` and `script.before/after`. Shipped: `no-secrets` and `ledger`. A `.before` hook that denies or fails stops the call.
- **Add your own** skills, agents, hooks and workflows with `AGENTIC_QE_MCP_EXTRA_DIR`; broken files stop the server at start.
- Layout: `assets/` is gone; `skills/`, `agents/`, `hooks/` and `workflows/` sit at the package root (npm and `.mcpb`).
- Fixed: brownfield requirement evidence now needs file, line and quote; editing a generated test after Gate 4 reopens Gate 4; the sign-off integrity block covers the ledger; the dashboard's editor and untrusted-ledger notes say what the server does; two test names carried the wrong SPEC ids.
- Fixed after a full run on a real repository: the dashboard's Results view shows the server's execution run; the next step comes from the workflow, so a run with no failures is complete; a design or code review no longer counts once its case or test changes (SPEC-032); a workflow step's result has one next hint, a "Workflow:" note naming the next step; the Activity view labels lifecycle actions as actions; the bundled skill texts name server forms and `skill_run` instead of typed approvals, `$ARGUMENTS`, Codex notes and script command lines; the README states the review verdict bands as they are.
- Playwright runs write an HTML report to `results/playwright-report/` next to the JUnit XML; the execution summary names it. The runner's `--reporter` flag had replaced the project's own reporters, so no HTML report was written.
- The `workflow-engine` branch stays independent of `main`: a pull request from it into `main` fails a required check (CONTRIBUTING).
- Docs: [docs/extending.md](docs/extending.md), a step-by-step guide to adding a skill, running it through the server, adding hooks, workflows and agents, changing the shipped ones and adding an action; [examples/extra/](examples/extra/) is its working example (a test keeps it loading); `AGENTIC_QE_MCP_EXTRA_DIR` is in the README's configuration table.
- Docs: SPEC-070 to SPEC-074, README sections on the workflow and on adding skills, hooks and workflows, and corrections to SPEC-025, 041, 042, 044 and 045.

## 0.2.1 (2026-12-04)

- Run by a person in a terminal, the server prints its help and exits instead of waiting silently on stdin, which looked like a hang on Windows. MCP clients pipe stdin, so they are not affected.
- `--version` and `--help`, and a clear message when Node.js is older than 22.
- README: prerequisites for Windows, macOS and Linux, a repository-access check, troubleshooting, CONTRIBUTING and SECURITY.
- CI: the Windows path test, artifact quota, actions v5.
- Dashboard: phase cards list the files the server writes; the editor preview hides the metadata comment.

## 0.2.0 (2026-12-04)

- Install with `npx -y github:sarveshtalele/agentic-qe-mcp`: the compiled server in `build/` is committed, so nothing builds on the user's machine. CI checks that `build/` matches the sources and that a packed install lists the tools.
- Claude Desktop extension (`agentic-qe.mcpb`, `npm run pack:mcpb`), attached to each `v*` release. It lists the 19 tools and asks for the project folder.
- README: install and per-tool approve or block for Claude Code, Claude Desktop, Codex, Antigravity and VS Code.
- Dashboard: the plugin's dashboard at full parity. Overview, gate pages with live gate reports, requirements, cases, traceability, results, defects, evidence, activity, rendered documents, ZIP download, live updates. Run documents can be edited and saved from the page; an edit to an approved gate's documents reopens it (SPEC-065).
- Skills: each skill's 15 scripts ship as bundled `.mjs` files run with plain `node`, with their assets and references (`npm run skills`, SPEC-066).
- Fix: the dashboard overview was blank when a run had a trust or coverage note.

## 0.1.0 (2026-12-03)

- First release: 19 tools, 23 prompts, 11 skills, six human-approved gates, hash-chained ledger, per-run progress log, read-only dashboard, macOS, Windows and Linux (SPEC-001 to SPEC-064).
