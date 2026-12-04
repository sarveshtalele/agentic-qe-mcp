// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// script.before: refuses to start a skill script whose arguments carry a secret (API key, token, password, private key).
// Arguments end up in the progress log and the ledger, so a secret there would be stored in the repository.
export default function noSecrets(event) {
  const found = event.findSecret(JSON.stringify(event.args ?? []));
  return found ? { deny: `the script arguments contain a secret (${found}); pass a file path instead` } : undefined;
}
