// Created 2026-12-03 21:57 IST by agentic-qe-mcp 0.1.0.
// Records a gate decision the person made: the gate report (JSON and MD) in the gate's phase folder, then the ledger
// entry with the fingerprint of the approved documents (SPEC-021, 023, 024).
import { PHASES } from "../vendor/layout.js";
import { appendLedger, fingerprint, GATE_NAMES } from "./state.js";
import { writeDoc } from "./workspace.js";
export const gatePhase = (gate) => PHASES.find((p) => p.gate === gate).id;
/** The gate report's Markdown; the dashboard also builds a live one from the current documents. */
export const gateMarkdown = (app, gate, decision, approver, check, withGaps) => [`# Gate ${gate} (${GATE_NAMES[gate]}): ${decision}`, "", `- **app**: ${app}`, `- **approver**: ${approver}`,
    ...(withGaps ? [`- **approved with gaps**: ${withGaps}`] : []), "",
    ...(check ? ["## Coverage check", "", `Result: ${check.ok ? "PASS" : "FAIL"}`, "", ...Object.entries(check.counts).map(([k, v]) => `- ${k}: ${v}`), "", ...(check.gaps.length ? ["### Open gaps", "", ...check.gaps.map((g) => `- ${g}`)] : [])] : []), ""].join("\n");
export function recordGate(ctx, gate, decision, approver, check, withGaps) {
    const report = {
        gate, name: GATE_NAMES[gate], decision, approver, withGaps: withGaps ?? null,
        check: check ? { ok: check.ok, counts: check.counts, gaps: check.gaps } : null
    };
    const md = gateMarkdown(ctx.app, gate, decision, approver, check, withGaps);
    const paths = writeDoc(ctx, gatePhase(gate), `gate-${gate}-report`, report, md);
    appendLedger(ctx.root, ctx.app, { event: "gate", gate, decision, approver, ...(withGaps ? { withGaps } : {}), ...(decision === "APPROVED" ? { fingerprint: fingerprint(ctx.root, ctx.app, gate) } : {}) });
    return [paths.json, paths.md];
}
