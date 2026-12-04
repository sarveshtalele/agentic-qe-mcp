---
name: qe-doctor
description: "Check agentic-qe health: Node version, installed plugin version against this repository, scope, registered hooks, foreign folders in the installed copy, ledger integrity, Playwright and MCP availability. Use when the user runs the qe-doctor skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-doctor."
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->
# qe-doctor

Call the `qe_doctor` tool and show its result. Read-only; it creates and changes nothing. Then suggest fixes for any failing check.
