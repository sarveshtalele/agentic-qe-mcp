<!--
  doc: agentic-qe-mcp security policy
  created_at: 2026-12-04 IST
  created_by: Claude (agentic-qe repository session)
-->
# Security

## Reporting a problem

Report a vulnerability privately through GitHub: **Security** tab > **Report a vulnerability** on this repository. Do not open a public issue for it. Include the version (`npx -y github:sarveshtalele/agentic-qe-mcp --version`), your client and OS, and the steps to reproduce.

## What the server guarantees

The rules, guardrails and limits are in [docs/security.md](docs/security.md). In short: people approve gates, file writes and test runs through forms; paths stay inside the repository; test commands come from an allowlist and run without a shell; secrets are refused in documents; every call is logged and the ledger is hash-chained. The dashboard listens on 127.0.0.1 only, needs the key from its link, and refuses other hosts and origins.

## Supported versions

Only the newest release gets fixes.
