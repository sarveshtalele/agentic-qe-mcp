// Created 2026-12-03 21:55 IST by agentic-qe-mcp 0.1.0.
// Coverage of a run, read by code from qe-output/<app>/: requirement -> plan scenario -> designed case -> test file ->
// result, and what each gate needs before it can be approved (SPEC-030..035). The rules are the plugin's
// hooks/src/coverage.ts checkGate, ported to this server's document shapes.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { checkDoc, type Kind } from "../vendor/confidence.ts";
import { readTestFile, scanTests, type TestFile } from "../vendor/inventory.ts";
import { isInside } from "../vendor/util.ts";
import { readDoc, writeDoc, type Ctx } from "./workspace.ts";
import { table } from "./markdown.ts";

export const LEVELS = ["Unit", "Integration", "E2E"] as const;
export type Level = (typeof LEVELS)[number];
export const SCENARIO_ID = /^SC-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d{3,}$/;
/** Case ids the JUnit name matcher (parse-junit caseIdOf) can read back: TC-<APP>-NNN, one app segment. */
export const CASE_ID = /^TC-[A-Z][A-Z0-9]*-\d{3,}$/;
export const REQ_ID = /^(REQ|FR|NFR)-[A-Z0-9]+(?:-[A-Z0-9]+)*-?\d{2,}$/;

const high = (p?: string) => !p || /^(p0|p1)$/i.test(p.trim());

export interface Coverage {
  app: string;
  requirements: { id: string; priority: string; evidence: boolean }[];
  scenarios: { id: string; area: string; level: Level | null; priority?: string; requirementIds: string[] }[];
  skippedLevels: { level: string; reason: string }[];
  declaredScenarios: number | null;
  cases: { id: string; scenarioIds: string[]; level: string; review?: string; audit?: string; codeReview?: string; codeAudit?: string }[];
  tests: { path: string; caseIds: string[]; exists: boolean; markers: string[]; assertions: number }[];
  results: Record<string, string>;
  reviews: { design: number; code: number; designProblems: string[]; codeProblems: string[]; designStale: string[]; codeStale: string[] };
  inventory: { files: number; tests: number; withMarkers: number; manifest: number };
}

const levelOf = (v: unknown): Level | null => (LEVELS as readonly string[]).includes(String(v)) ? (v as Level) : null;

/** What a review looked at, as sha256: the designed case (design) or the test files that carry the case (code).
 *  A review records it as subject_sha; when the case or its tests change, the review no longer counts. */
export function subjectSha(root: string, app: string, kind: Kind, id: string): string | null {
  const h = createHash("sha256");
  if (kind === "design") {
    const c = (readDoc(root, app, "design", "test_cases")?.cases ?? []).find((x: any) => String(x.id) === id);
    return c ? h.update(JSON.stringify(c)).digest("hex") : null;
  }
  const files = (readDoc(root, app, "generation", "manifest")?.files ?? []).filter((f: any) => (f.caseIds ?? []).map(String).includes(id)).map((f: any) => String(f.path)).sort();
  if (!files.length) return null;
  for (const f of files) {
    const abs = resolve(root, f);
    h.update(`${f}\0`);
    if (isInside(root, abs) && existsSync(abs) && statSync(abs).isFile()) h.update(readFileSync(abs));
    h.update("\0");
  }
  return h.digest("hex");
}
/** Reviews of a case that changed since (subject_sha differs) are left out; ids are returned as stale. */
function fresh<T extends { subject_sha?: string }>(root: string, app: string, kind: Kind, items: T[], idOf: (x: T) => string): { keep: T[]; stale: string[] } {
  const keep: T[] = [], stale: string[] = [];
  for (const x of items) (x.subject_sha && x.subject_sha !== subjectSha(root, app, kind, idOf(x)) ? stale.push(idOf(x)) : keep.push(x));
  return { keep, stale };
}

/** Effective verdict per id from a review record, after the plugin rubric checks (confidence.checkDoc). */
function reviewVerdicts(root: string, app: string, doc: any, kind: Kind): { map: Map<string, string>; problems: string[]; stale: string[] } {
  const map = new Map<string, string>(), problems: string[] = [];
  if (!doc) return { map, problems, stale: [] };
  const { keep, stale } = fresh(root, app, kind, Array.isArray(doc.items) ? doc.items : [], (x: any) => String(x.tc_id));
  const { items } = checkDoc({ ...doc, items: keep }, kind, root, true);
  for (const i of items) {
    map.set(i.tc_id, i.effective);
    if (i.problems.length) problems.push(`${i.tc_id}: ${i.problems[0]}`);
  }
  return { map, problems, stale };
}

export function buildCoverage(root: string, app: string): Coverage {
  const req = readDoc(root, app, "requirements", "requirements");
  const plan = readDoc(root, app, "plan", "plan");
  const design = readDoc(root, app, "design", "test_cases");
  const manifest = readDoc(root, app, "generation", "manifest");
  const summary = readDoc(root, app, "execution", "summary");

  const requirements = (req?.requirements ?? []).map((r: any) => ({ id: String(r.id), priority: String(r.priority ?? ""), evidence: !!(r.evidence && (r.evidence.file || r.evidence.storyId)) }));
  const scenarios = (plan?.scenarios ?? []).map((s: any) => ({ id: String(s.id ?? ""), area: String(s.area ?? ""), level: levelOf(s.level), priority: s.priority, requirementIds: (s.requirementIds ?? []).map(String) }));
  const dReview = reviewVerdicts(root, app, readDoc(root, app, "design", "confidence"), "design");
  const cReview = reviewVerdicts(root, app, readDoc(root, app, "generation", "confidence"), "code");
  const audit = (phase: string) => new Map<string, string>(fresh(root, app, phase === "design" ? "design" : "code", readDoc(root, app, phase, "audit")?.verdicts ?? [], (v: any) => String(v.id)).keep.map((v: any) => [String(v.id), String(v.verdict)]));
  const dAudit = audit("design"), cAudit = audit("generation");
  const cases = (design?.cases ?? []).map((c: any) => {
    const id = String(c.id);
    return { id, scenarioIds: (c.planScenarioIds ?? []).map(String), level: String(c.level ?? ""), review: dReview.map.get(id), audit: dAudit.get(id), codeReview: cReview.map.get(id), codeAudit: cAudit.get(id) };
  });
  const tests = (manifest?.files ?? []).map((f: any) => {
    const abs = resolve(root, String(f.path));
    const tf: TestFile | null = isInside(root, abs) ? readTestFile(root, abs) : null;
    return { path: String(f.path), caseIds: (f.caseIds ?? []).map(String), exists: !!tf, markers: tf?.markers ?? [], assertions: tf?.assertions ?? 0 };
  });
  const results: Record<string, string> = {};
  for (const c of summary?.cases ?? []) if (c.caseId) results[String(c.caseId)] = String(c.status);
  const inv = scanTests(root);
  return {
    app, requirements, scenarios, skippedLevels: (plan?.skippedLevels ?? []).map((x: any) => ({ level: String(x.level), reason: String(x.reason ?? "") })),
    declaredScenarios: Number.isFinite(Number(plan?.totalScenarios)) ? Number(plan.totalScenarios) : null,
    cases, tests, results,
    reviews: { design: dReview.map.size, code: cReview.map.size, designProblems: dReview.problems, codeProblems: cReview.problems, designStale: dReview.stale, codeStale: cReview.stale },
    inventory: { files: inv.files.length, tests: inv.files.reduce((a, f) => a + f.tests, 0), withMarkers: inv.files.filter((f) => f.markers.length).length, manifest: tests.length }
  };
}

export interface GateCheck { gate: number; ok: boolean; gaps: string[]; counts: Record<string, number> }

/** What gate N needs. Gate 0 has no coverage rule. Every list is cut at 25 ids, like the plugin's. */
export function checkGate(cov: Coverage, gate: number): GateCheck {
  const gaps: string[] = [];
  const gap = (msg: string, list: string[] = []) => gaps.push(list.length ? `${msg}: ${list.slice(0, 25).join(", ")}${list.length > 25 ? ` and ${list.length - 25} more` : ""}` : msg);
  const counts = { requirements: cov.requirements.length, scenarios: cov.scenarios.length, cases: cov.cases.length, tests: cov.tests.length, results: Object.keys(cov.results).length };

  if (gate >= 1) { // SPEC-030
    if (!cov.requirements.length) gap("02-requirements/requirements.json lists no requirements");
    const noEv = cov.requirements.filter((r) => !r.evidence).map((r) => r.id);
    if (noEv.length) gap("requirements without source evidence", noEv);
  }
  if (gate >= 2) { // SPEC-031
    if (!cov.scenarios.length) gap("03-plan/plan.json has no scenarios");
    const bad = cov.scenarios.filter((s) => !SCENARIO_ID.test(s.id)).map((s) => s.id || "(no id)");
    if (bad.length) gap("scenario ids not in the form SC-<AREA>-NNN", bad);
    const seen = new Set<string>(), dup = cov.scenarios.map((s) => s.id).filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
    if (dup.length) gap("duplicate scenario ids", [...new Set(dup)]);
    const noLevel = cov.scenarios.filter((s) => !s.level).map((s) => s.id);
    if (noLevel.length) gap("scenarios without a level (Unit, Integration or E2E)", noLevel);
    if (cov.declaredScenarios !== null && cov.declaredScenarios !== cov.scenarios.length) gap(`the plan says ${cov.declaredScenarios} scenarios but lists ${cov.scenarios.length}`);
    for (const l of LEVELS) if (cov.scenarios.length && !cov.scenarios.some((s) => s.level === l) && !cov.skippedLevels.some((x) => x.level === l && x.reason.trim().length >= 10)) gap(`no ${l} scenarios and no written reason in skippedLevels`);
    const covered = new Set(cov.scenarios.flatMap((s) => s.requirementIds));
    const unplanned = cov.requirements.filter((r) => high(r.priority) && !covered.has(r.id)).map((r) => r.id);
    if (cov.scenarios.length && unplanned.length) gap("P0/P1 requirements with no plan scenario", unplanned);
  }
  if (gate >= 3) { // SPEC-032
    const designed = new Set(cov.cases.flatMap((c) => c.scenarioIds));
    const undesigned = cov.scenarios.filter((s) => !designed.has(s.id)).map((s) => s.id);
    if (undesigned.length) gap(`plan scenarios with no designed case (${cov.scenarios.length - undesigned.length} of ${cov.scenarios.length} designed)`, undesigned);
    const known = new Set(cov.scenarios.map((s) => s.id));
    const unlinked = cov.cases.filter((c) => !c.scenarioIds.length || c.scenarioIds.some((id) => !known.has(id))).map((c) => c.id);
    if (unlinked.length) gap("cases whose planScenarioIds are missing or not in the plan", unlinked);
    if (cov.reviews.designStale.length) gap("cases changed after their design review (review them again)", cov.reviews.designStale);
    const noReview = cov.cases.filter((c) => !c.review).map((c) => c.id);
    if (noReview.length) gap("cases with no design confidence review (agent-confidence-reviewer, then qe_review_save)", noReview);
    const rejected = cov.cases.filter((c) => c.review === "REJECT").map((c) => c.id);
    if (rejected.length) gap("cases the confidence review REJECTs (fix them and review again)", rejected);
    const noAudit = cov.cases.filter((c) => !c.audit).map((c) => c.id);
    if (noAudit.length) gap("cases with no coverage audit (agent-coverage-auditor, then qe_review_save)", noAudit);
    const notCovering = cov.cases.filter((c) => c.audit && c.audit !== "COVERS").map((c) => `${c.id} (${c.audit})`);
    if (notCovering.length) gap("cases the coverage auditor says do not cover their scenario", notCovering);
  }
  if (gate >= 4) { // SPEC-033
    const markerOf = new Map<string, string[]>();
    for (const t of cov.tests) {
      if (!t.exists) gap(`manifest lists ${t.path}, which does not exist`);
      if (/^(docs|qe-output)\//.test(t.path)) gap(`${t.path} is under docs/ or qe-output/; tests belong in the project's test folders`);
      for (const id of t.markers) markerOf.set(id, [...(markerOf.get(id) ?? []), t.path]);
    }
    const ids = new Set(cov.cases.map((c) => c.id));
    const ungenerated = cov.cases.filter((c) => !markerOf.has(c.id)).map((c) => c.id);
    if (ungenerated.length) gap(`designed cases with no test file carrying "CASE_ID: <id>" (${cov.cases.length - ungenerated.length} of ${cov.cases.length} generated)`, ungenerated);
    const foreign = [...markerOf.keys()].filter((id) => !ids.has(id));
    if (foreign.length) gap("CASE_ID markers that are not designed case ids", foreign);
    if (cov.reviews.codeStale.length) gap("tests changed after their code review (review them again)", cov.reviews.codeStale);
    const noCode = cov.cases.filter((c) => markerOf.has(c.id) && !c.codeReview).map((c) => c.id);
    if (noCode.length) gap("generated tests with no code confidence review", noCode);
    const codeRejected = cov.cases.filter((c) => c.codeReview === "REJECT").map((c) => c.id);
    if (codeRejected.length) gap("tests the code confidence review REJECTs", codeRejected);
    const noCodeAudit = cov.cases.filter((c) => markerOf.has(c.id) && !c.codeAudit).map((c) => c.id);
    if (noCodeAudit.length) gap("generated tests with no code coverage audit", noCodeAudit);
    const codeNot = cov.cases.filter((c) => c.codeAudit && c.codeAudit !== "COVERS").map((c) => `${c.id} (${c.codeAudit})`);
    if (codeNot.length) gap("tests the coverage auditor says do not exercise their case", codeNot);
  }
  if (gate >= 5) { // SPEC-034
    const unrun = cov.cases.filter((c) => !cov.results[c.id]).map((c) => c.id);
    if (unrun.length) gap(`designed cases with no test result (${cov.cases.length - unrun.length} of ${cov.cases.length} executed)`, unrun);
  }
  return { gate, ok: gaps.length === 0, gaps, counts };
}

/** Writes qe-output/<app>/coverage-map.json and .md and returns the coverage with every gate's check. */
export function writeCoverage(ctx: Ctx): { cov: Coverage; checks: GateCheck[]; paths: { json: string; md: string } } {
  const cov = buildCoverage(ctx.root, ctx.app);
  const checks = [1, 2, 3, 4, 5].map((g) => checkGate(cov, g));
  const rows = cov.scenarios.map((s) => {
    const cs = cov.cases.filter((c) => c.scenarioIds.includes(s.id));
    return { scenario: s.id, area: s.area, level: s.level ?? "?", requirements: s.requirementIds.join(", "), cases: cs.map((c) => c.id).join(", ") || "**none**", tests: `${cs.filter((c) => cov.tests.some((t) => t.markers.includes(c.id))).length}/${cs.length}`, results: cs.map((c) => cov.results[c.id] ?? "-").join(", ") || "-" };
  });
  const md = [`# Coverage map: ${ctx.app}`, "", "Built by agentic-qe-mcp from the documents on disk and checked at every gate.", "",
    table(checks.map((c) => ({ gate: c.gate, check: c.ok ? "PASS" : "FAIL", gaps: c.gaps.join("<br>") || "-" }))),
    `Requirements ${cov.requirements.length} · scenarios ${cov.scenarios.length} · cases ${cov.cases.length} · test files ${cov.tests.length} · results ${Object.keys(cov.results).length}`, "",
    table(rows, ["scenario", "area", "level", "requirements", "cases", "tests", "results"])].join("\n");
  const paths = writeDoc(ctx, "app", "coverage-map", { checks, coverage: cov }, md);
  return { cov, checks, paths };
}

export const gateCheckText = (c: GateCheck) => [`Gate ${c.gate} check: ${c.ok ? "PASS" : "FAIL"}`, `requirements ${c.counts.requirements} · scenarios ${c.counts.scenarios} · cases ${c.counts.cases} · test files ${c.counts.tests} · results ${c.counts.results}`, ...c.gaps.map((g) => `- ${g}`)].join("\n");
