<!--
  doc: agentic-qe-mcp changelog
  created_at: 2026-12-04 IST
  created_by: Claude (agentic-qe repository session)
-->
# Changelog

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
