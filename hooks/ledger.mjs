// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// step.after and script.after: records every completed workflow step and every skill script run in the run's
// hash-chained ledger, so the audit trail shows what ran, in which order, and whether it worked.
export default function ledger(event) {
  if (!event.app) return;
  event.ledger(event.event === "script.after"
    ? { skill: event.skill, script: event.script, args: event.args, ok: event.ok }
    : { workflow: event.workflow ?? null, step: event.step ?? null, skill: event.skill ?? null, action: event.action ?? null, ok: event.ok });
}
