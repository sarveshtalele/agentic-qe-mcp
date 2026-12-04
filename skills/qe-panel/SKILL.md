---
name: qe-panel
description: "Show QE progress in one view: phases in order, gates 0-5, test counts per level, blockers, ledger trust and the next command; with --serve, the link to the live browser dashboard; with --export, a read-only HTML snapshot of it. Use when the user runs the qe-panel skill (skill_run, or workflow_next in the qe-lifecycle workflow) or $qe-panel, or asks for QE status, progress or the dashboard link."
argument-hint: "[<app>] [--once|--watch|--split|--serve|--export|--session]"
disable-model-invocation: true
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->
# qe-panel

Show where a run stands: `skill_run` skill `qe-panel` action `qe_status` (or `workflow_status` for the step list). For the live browser dashboard call `qe_dashboard` and give the person the link it returns. Numbers you report come from these results only; never state counts of your own.
Gate checks and approvals: action `qe_gate_check` (read-only) and `qe_gate_approve` (asks the person through a form; never answer it for them).
