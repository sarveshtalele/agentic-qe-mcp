// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Workflows as data. workflows/<name>.json lists ordered steps; the server, not the model, decides which step is
// current. A step is one of:
//   action  { "id", "skill", "action" | "actions", "args"?, "agents"?, "auto"?, "when"?, "done" }  the skill's action;
//           the model writes its input (or, with "auto": true, the server runs it with no input)
//   gate    { "id", "gate": 1-4 }                         the coverage check, then the person's approval form
//   script  { "id", "skill", "script", "args": [...], "done"? }  the server runs a skill script
// "done" says when a step is finished, read from what is on disk: { "gate": n } approved, { "doc": "phase.name" },
// { "docs": [...] }, { "executionPassed": true }, { "reviewed": "design" | "code" } (every case, or every generated test,
// has a confidence review and an audit made after its last change). Nothing else is stored, so an edit that reopens a gate makes its
// step current again. "when": { "mode": "greenfield" } or { "executionFailed": true } skips a step otherwise.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { actions } from "./actions.ts";
import { contentDirs, loadSkills, type Skill } from "./skills.ts";
import { gateStatus, readRun } from "./state.ts";
import { buildCoverage } from "./coverage.ts";
import { phaseRel, readDoc } from "./workspace.ts";

export type Done = { gate?: number; doc?: string; docs?: string[]; executionPassed?: boolean; reviewed?: "design" | "code" };
export type Step = {
  id: string; title?: string; skill?: string; action?: string; actions?: string[]; args?: Record<string, unknown>;
  agents?: string[]; auto?: boolean; gate?: number; script?: string; scriptArgs?: string[];
  when?: { mode?: string; executionFailed?: boolean }; done?: Done;
};
export type Workflow = { name: string; description: string; steps: Step[]; file: string };

export const stepKind = (s: Step): "gate" | "script" | "action" => (s.gate !== undefined ? "gate" : s.script ? "script" : "action");
export const stepActions = (s: Step): string[] => (s.gate !== undefined ? ["qe_gate_approve"] : s.actions ?? (s.action ? [s.action] : []));

export function loadWorkflows(dirs = contentDirs(), skills: Map<string, Skill> = loadSkills(dirs)): Map<string, Workflow> {
  const out = new Map<string, Workflow>();
  for (const base of dirs) {
    const folder = join(base, "workflows");
    if (!existsSync(folder)) continue;
    for (const f of readdirSync(folder).filter((n) => n.endsWith(".json")).sort()) {
      const file = join(folder, f), wf = JSON.parse(readFileSync(file, "utf-8")) as Workflow;
      const errs: string[] = [], ids = new Set<string>();
      if (!wf.name || !Array.isArray(wf.steps) || !wf.steps.length) errs.push("needs a name and at least one step");
      for (const s of wf.steps ?? []) {
        if (!s.id || ids.has(s.id)) errs.push(`step ids must be present and unique (${s.id ?? "?"})`);
        ids.add(s.id);
        const kind = stepKind(s);
        if (kind === "gate" && !(Number.isInteger(s.gate) && s.gate! >= 1 && s.gate! <= 4)) errs.push(`${s.id}: gate must be 1-4 (gate 0 is the start step, gate 5 the sign-off step)`);
        if (kind !== "gate" && (!s.skill || !skills.has(s.skill))) errs.push(`${s.id}: unknown skill ${s.skill}`);
        if (kind === "script" && s.skill && !skills.get(s.skill)?.scripts.includes(s.script!)) errs.push(`${s.id}: skill ${s.skill} has no script ${s.script}`);
        if (kind === "action" && !stepActions(s).length) errs.push(`${s.id}: names no action`);
        for (const a of stepActions(s)) if (!actions.has(a)) errs.push(`${s.id}: unknown action ${a}`);
        if (kind !== "gate" && !s.done) errs.push(`${s.id}: needs "done"`);
      }
      if (errs.length) throw new Error(`workflows/${f}: ${errs.join("; ")}`);
      out.set(wf.name, { ...wf, file });
    }
  }
  return out;
}

const executionStatus = (root: string, app: string): string | undefined => readDoc(root, app, "execution", "summary")?.status;

export function isDone(root: string, app: string, s: Step): boolean {
  const d: Done = s.gate !== undefined ? { gate: s.gate } : s.done ?? {};
  const has = (key: string) => { const [phase, name] = key.split("."); return existsSync(join(root, phaseRel(app, phase), `${name}.json`)); };
  if (d.gate !== undefined && gateStatus(root, app)[d.gate]?.state !== "APPROVED") return false;
  if (d.doc && !has(d.doc)) return false;
  if (d.docs && !d.docs.every(has)) return false;
  if (d.executionPassed && executionStatus(root, app) !== "PASS") return false;
  if (d.reviewed) {
    const cov = buildCoverage(root, app);
    const tested = new Set(cov.tests.flatMap((t) => t.caseIds));
    const due = cov.cases.filter((c) => d.reviewed === "design" || tested.has(c.id));
    if (!due.length || !due.every((c) => (d.reviewed === "design" ? c.review && c.audit : c.codeReview && c.codeAudit))) return false;
  }
  return true;
}

export function applies(root: string, app: string, s: Step): boolean {
  const run = readRun(root, app);
  if (s.when?.mode && run?.mode !== s.when.mode) return false;
  if (s.when?.executionFailed && !["FAIL", "TIMEOUT", "INCONCLUSIVE"].includes(executionStatus(root, app) ?? "")) return false;
  return true;
}

/** Every step with its state; the current step is the first that applies and is not done. Before qe_start, step 1. */
export function progressOf(root: string, app: string, wf: Workflow) {
  const run = readRun(root, app);
  let current: Step | null = null;
  const steps = wf.steps.map((s) => {
    const state = !run ? (s === wf.steps[0] ? "current" : "pending") : !applies(root, app, s) ? "skipped" : isDone(root, app, s) ? "done" : current ? "pending" : "current";
    if (state === "current") current = s;
    return { id: s.id, title: s.title ?? s.id, kind: stepKind(s), skill: s.skill ?? null, actions: stepActions(s), state };
  });
  return { workflow: wf.name, current: current as Step | null, steps };
}
