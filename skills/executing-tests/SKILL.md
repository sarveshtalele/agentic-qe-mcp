---
name: executing-tests
description: Dispatches test execution to local isolated runner adapters, capturing traces, standard streams, and JUnit XML reports. Use when executing automated tests.
metadata:
  author: Sarvesh Talele
  version: "1.6.0"
---

<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->

# Executing Tests

Executes test suites using runner adapters in project-local environments with structured log streaming and timeout enforcement.

## When to use
Activate when running `the qe-execute skill (skill_run, or workflow_next in the qe-lifecycle workflow)`, or whenever invoking test runners to capture verified pass/fail execution evidence.

## Runner Adapters
Consult [references/RUNNER_REGISTRY.md](references/RUNNER_REGISTRY.md) for the allowed commands and report paths across Playwright, Vitest, PyTest, Maven and Gradle. Pinned tool versions: [references/VERSIONS.md](references/VERSIONS.md).

## Playwright UI runs
Set `BASE_URL` in the environment. If the Playwright MCP server is connected (`mcp__playwright__browser_navigate`, `mcp__playwright__browser_snapshot`), use `browser_snapshot` to read the real accessibility tree when a locator fails; otherwise read the page source. MCP setup is opt-in and never auto-started.

In greenfield mode the first run of test-first suites records a RED baseline: failures are expected until the app exists and are reported as baseline, not as defects.

## Screenshot evidence (required)
Run every UI suite with screenshots on (`screenshot: "on"`, or `testInfo.attach` per step). After the run, copy them out of the Playwright report: `skill_run` with script `collect-evidence` and args `results/playwright.json qe-output/<app>/06-execution/evidence/e2e`. It writes `<caseId>-<step>.png` for each image attachment (base64 bodies and files), keeps only real PNG or JPEG data up to 5 MB, and refuses paths outside the project. `test-results/` is cleaned by the next run, so a screenshot that is not copied here is lost. The Gate 5 report embeds every image in `06-execution/evidence/`, and the dashboard flags any it does not show.

## MCP evidence
After the UI suite runs, write a plan `[{caseId, url, title?}]` from each E2E case's page to `qe-output/<app>/06-execution/evidence/mcp-plan.json` and run `skill_run` with script `mcp-evidence` and args `qe-output/<app>/06-execution/evidence/mcp-plan.json qe-output/<app>/06-execution/evidence/mcp/`. It drives the Playwright MCP server headless and writes `<caseId>.png`, `<caseId>.snapshot.md` and `mcp-evidence.json`. With `BASE_URL` set, only its exact origin (host and port) is visited. Without it, only `localhost` URLs on the ports named in the plan (or `--port`) are visited, and well-known service ports are refused. A page that redirects to any other origin is recorded as `ok: false`; the redirect is detected after the browser follows it. If the MCP server cannot start (offline, or Node tooling missing), record "MCP evidence skipped: <reason>" and continue; test-runner screenshots remain the primary evidence.

## Scripts
- `skill_run` with script `parse-junit` and args `<results/junit.xml>` prints a JSON summary (total, passed, failed, skipped, durationMs, status, failures, cases); writes nothing.
- `skill_run` with script `run-isolated` and args `<total> <passed> <failed> <durationMs>` prints the verdict for raw counts (`INCONCLUSIVE` when total is 0).
- `scripts/mcp-evidence.mjs`: see MCP evidence above.
- `scripts/collect-evidence.mjs`: see Screenshot evidence above.

The server runs these scripts (skill_run with skill, script and args); paths in args are relative to the repository. By hand: node <skill folder>/scripts/<name>.mjs.

## Verdict Integrity Rule
A run is ONLY marked `PASS` if test evidence confirms at least one executed passing test and zero failures. Empty suites or configuration errors are strictly marked `INCONCLUSIVE`.
