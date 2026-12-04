---
name: todo-scan
description: "Lists TODO and FIXME comments in the repository's source files. Use before planning tests, to see the gaps the code itself admits."
---

<!-- Created 2026-12-04 IST by agentic-qe-mcp 0.3.0: an example skill for docs/extending.md. -->

# todo-scan

## What it does

1. Run the `scan` script (skill_run with script `scan` and args `["src"]`). It prints JSON, `{count, items: [{file, line, text}]}`, and writes nothing.
2. To keep the list with the run, run the `save` script with args `["<app-name>", "src"]`. It writes `qe-output/<app-name>/todo-report.json`, so the server asks the person first.
3. Read the items. Name each one that touches a requirement in the plan, and say which test level should cover it.
