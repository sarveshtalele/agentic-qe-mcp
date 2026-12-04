// Created 2026-12-03 22:12 IST by agentic-qe-mcp 0.1.0.
// Analysis phases: the client's model writes the content, these tools check it by code and save it as JSON and
// Markdown (SPEC-040..043): qe_stories_save, qe_requirements_save, qe_plan_save, qe_design_save, qe_data_save,
// qe_review_save.
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import * as z from "zod/v4";
import { checkDoc, RUBRIC } from "../vendor/confidence.js";
import { isInside } from "../vendor/util.js";
import { CASE_ID, LEVELS, REQ_ID, SCENARIO_ID, subjectSha } from "../engine/coverage.js";
import { table } from "../engine/markdown.js";
import { ctxOf, gateStatus, requireGate, requireRun } from "../engine/state.js";
import { checkApp, fail, phaseRel, readDoc, resolveRoot, writeDoc, writeFile } from "../engine/workspace.js";
import { appArg, done, guarded, rootArg, ToolOut, WRITE } from "./common.js";
const PRIORITY = z.enum(["P0", "P1", "P2", "P3"]);
const CASE_TYPE = z.enum(["Positive", "Negative", "Exception", "Boundary"]);
/** Lines of a file inside root, or null when it is outside, missing, not a file, or over 5 MB. */
function linesOf(root, file) {
    const abs = resolve(root, file);
    if (!isInside(root, abs))
        return null;
    try {
        const st = statSync(abs);
        if (!st.isFile() || st.size > 5 * 1024 * 1024)
            return null;
        return readFileSync(abs, "utf-8").split("\n");
    }
    catch {
        return null;
    }
}
const csvCell = (v) => { const s = Array.isArray(v) ? v.join("\n") : String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows, cols) => [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
/** A later edit to an approved gate's documents reopens it; say so instead of failing silently. */
function reopenNote(root, app, gate) {
    return gateStatus(root, app)[gate].state === "CHANGED" ? ` Gate ${gate} was approved before this change and is now CHANGED: run qe_gate_approve gate ${gate} again.` : "";
}
const StoryCase = z.object({
    id: z.string().describe("TC-<APP>-NNN"), type: CASE_TYPE, scenario: z.string().min(3), precondition: z.string().default(""), testData: z.string().default(""),
    steps: z.array(z.string()).min(1), expected: z.string().min(1), priority: PRIORITY.default("P2"), automation: z.boolean().default(true), remarks: z.string().default("")
});
const Story = z.object({
    id: z.string().regex(/^US-[A-Z0-9]+-\d{3,}$/).describe("US-<APP>-NNN"), role: z.string().min(2), action: z.string().min(3), benefit: z.string().min(3),
    priority: PRIORITY, acceptance: z.array(z.object({ given: z.string(), when: z.string(), then: z.string() })).min(1), cases: z.array(StoryCase)
});
const Evidence = z.object({
    file: z.string().optional().describe("brownfield: repository path the requirement is read from"),
    line: z.number().int().min(1).optional(), quote: z.string().optional().describe("text found within 3 lines of `line`"),
    storyId: z.string().optional().describe("greenfield: the US-<APP>-NNN story it comes from")
});
const Requirement = z.object({
    id: z.string().describe("REQ-<AREA>-NN, FR-..., NFR-..."), title: z.string().min(3), text: z.string().min(10), type: z.enum(["functional", "non-functional", "api-contract", "security", "data"]).default("functional"),
    priority: PRIORITY, area: z.string().min(1), evidence: Evidence
});
const Scenario = z.object({
    id: z.string().describe("SC-<AREA>-NNN"), area: z.string().min(1), title: z.string().min(3), level: z.enum(LEVELS), priority: PRIORITY,
    requirementIds: z.array(z.string()).min(1), risk: z.enum(["high", "medium", "low"]).default("medium"), technique: z.string().optional().describe("equivalence, boundary, state transition, decision table ...")
});
const DesignCase = z.object({
    id: z.string().describe("TC-<APP>-NNN"), title: z.string().min(3), planScenarioIds: z.array(z.string()).min(1), level: z.enum(LEVELS), type: CASE_TYPE, priority: PRIORITY,
    component: z.object({ file: z.string(), line: z.number().int().min(1).optional(), symbol: z.string().optional() }).describe("the code under test"),
    preconditions: z.array(z.string()).default([]), steps: z.array(z.string()).min(1), expected: z.string().min(1),
    oracle: z.enum(["specified", "derived", "consistency", "regression"]).describe("how the expected result is known"), dataRefs: z.array(z.string()).default([])
});
const ReviewItem = z.object({
    id: z.string().describe("the case id, TC-<APP>-NNN"),
    confidence: z.object({
        scores: z.record(z.string(), z.number().int()), total: z.number().int(), verdict: z.enum(["APPROVED", "REVISE", "REJECT"]),
        component: z.object({ file: z.string(), line: z.number().int().optional(), symbol: z.string().optional() }).optional().describe("design: the code under test"),
        file: z.string().optional().describe("code: the test file"),
        flaws: z.array(z.object({ dimension: z.string(), evidence: z.string().describe("path:line"), fix: z.string() })).default([])
    }).optional(),
    audit: z.object({ verdict: z.enum(["COVERS", "PARTIAL", "MISSES"]), reason: z.string().min(5), evidence: z.string().optional() }).optional()
});
export function registerAnalysis(server) {
    server.registerTool("qe_stories_save", {
        title: "Save user stories and their test cases",
        description: "Greenfield (optional in brownfield): saves BA-style stories (As a / I want / so that, Given/When/Then) and the case table. Every story needs at least 1 Positive, 2 Negative and 1 Exception case. Writes user_stories.json/.md, test_cases.csv and jira_import.csv.ts.",
        inputSchema: z.object({ app: appArg, root: rootArg, stories: z.array(Story).min(1) }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_stories_save", async ({ app, root: r, stories }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 0, "qe_stories_save");
        const errs = [], seen = new Set();
        for (const s of stories) {
            if (seen.has(s.id))
                errs.push(`duplicate story ${s.id}`);
            seen.add(s.id);
            const n = (t) => s.cases.filter((c) => c.type === t).length;
            if (n("Positive") < 1 || n("Negative") < 2 || n("Exception") < 1)
                errs.push(`${s.id} needs at least 1 Positive, 2 Negative and 1 Exception case (has ${n("Positive")}/${n("Negative")}/${n("Exception")})`);
            for (const c of s.cases) {
                if (!CASE_ID.test(c.id))
                    errs.push(`${c.id}: case ids are TC-<APP>-NNN`);
                if (seen.has(c.id))
                    errs.push(`duplicate case ${c.id}`);
                seen.add(c.id);
            }
        }
        if (errs.length)
            fail(...errs);
        const c = ctxOf(root, app);
        const rows = stories.flatMap((s) => s.cases.map((k) => ({ "TC ID": k.id, "User Story ID": s.id, Scenario: k.scenario, Type: k.type, Precondition: k.precondition, "Test Data": k.testData, Steps: k.steps.map((x, i) => `${i + 1}. ${x}`), "Expected Result": k.expected, Priority: k.priority, "Automation Candidate": k.automation ? "Yes" : "No", Remarks: k.remarks })));
        const cols = ["TC ID", "User Story ID", "Scenario", "Type", "Precondition", "Test Data", "Steps", "Expected Result", "Priority", "Automation Candidate", "Remarks"];
        const md = [`# User stories: ${app}`, "", ...stories.flatMap((s) => [`## ${s.id} (${s.priority})`, "", `**As a** ${s.role}, **I want to** ${s.action} **so that** ${s.benefit}.`, "", "Acceptance criteria:", "", ...s.acceptance.map((a) => `- **Given** ${a.given} **when** ${a.when} **then** ${a.then}`), ""]), "## Test cases", "", table(rows.map((x) => ({ ...x, Steps: x.Steps.join("<br>") })), cols)].join("\n");
        const p = writeDoc(c, "requirements", "user_stories", { stories }, md);
        const base = phaseRel(app, "requirements");
        writeFile(root, `${base}/test_cases.csv`, csv(rows, cols));
        const jira = stories.flatMap((s) => [{ "Issue Type": "Story", Summary: `${s.id}: ${s.action}`, Description: `As a ${s.role}, I want to ${s.action} so that ${s.benefit}.\n\n${s.acceptance.map((a) => `Given ${a.given} when ${a.when} then ${a.then}`).join("\n")}`, Priority: s.priority, Labels: "agentic-qe", "Parent ID": "" },
            ...s.cases.map((k) => ({ "Issue Type": "Test", Summary: `${k.id}: ${k.scenario}`, Description: `${k.type}. Steps:\n${k.steps.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nExpected: ${k.expected}`, Priority: k.priority, Labels: "agentic-qe", "Parent ID": s.id }))]);
        writeFile(root, `${base}/jira_import.csv`, csv(jira, ["Issue Type", "Summary", "Description", "Priority", "Labels", "Parent ID"]));
        return done({ ok: true, app, message: `Saved ${stories.length} stories with ${rows.length} test cases.${reopenNote(root, app, 1)}`, files: [p.json, p.md, `${base}/test_cases.csv`, `${base}/jira_import.csv`], next: "prompt qe-requirements, then qe_requirements_save" });
    }));
    server.registerTool("qe_requirements_save", {
        title: "Save requirements with evidence",
        description: "Saves requirements. Brownfield: each needs evidence {file, line, quote} the server checks against the repository (file exists, line in range, quote within 3 lines). Greenfield: evidence.storyId must name a saved story. Writes requirements.json/.md. Then ask the person to approve Gate 1 with qe_gate_approve.",
        inputSchema: z.object({ app: appArg, root: rootArg, requirements: z.array(Requirement).min(1), personas: z.array(z.string()).optional(), apiContracts: z.array(z.object({ method: z.string(), path: z.string(), evidence: z.string() })).optional() }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_requirements_save", async ({ app, root: r, requirements, personas, apiContracts }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 0, "qe_requirements_save");
        const run = requireRun(root, app);
        const stories = new Set((readDoc(root, app, "requirements", "user_stories")?.stories ?? []).map((s) => s.id));
        const errs = [], seen = new Set();
        for (const q of requirements) {
            if (!REQ_ID.test(q.id))
                errs.push(`${q.id}: ids are REQ-<AREA>-NN (or FR-/NFR-)`);
            if (seen.has(q.id))
                errs.push(`duplicate requirement ${q.id}`);
            seen.add(q.id);
            const e = q.evidence;
            if (e.storyId) {
                if (!stories.has(e.storyId))
                    errs.push(`${q.id}: story ${e.storyId} is not in user_stories.json`);
                continue;
            }
            if (!e.file) {
                errs.push(`${q.id}: evidence needs a repository file${run.mode === "greenfield" ? " or a storyId" : ""}`);
                continue;
            }
            const lines = linesOf(root, e.file);
            if (!lines) {
                errs.push(`${q.id}: evidence file ${e.file} is not a readable file in the repository`);
                continue;
            }
            if (!e.line || !e.quote) {
                errs.push(`${q.id}: brownfield evidence needs file, line and quote (the plugin's file:line plus quote rule)`);
                continue;
            }
            if (e.line > lines.length)
                errs.push(`${q.id}: ${e.file} has ${lines.length} lines, not ${e.line}`);
            {
                const from = e.line ? Math.max(0, e.line - 4) : 0, to = e.line ? e.line + 3 : lines.length;
                const norm = (s) => s.replace(/\s+/g, " ").trim();
                if (!norm(lines.slice(from, to).join("\n")).includes(norm(e.quote)))
                    errs.push(`${q.id}: the quote is not in ${e.file}${e.line ? ` near line ${e.line}` : ""}`);
            }
        }
        if (errs.length)
            fail(...errs);
        const md = [`# Requirements: ${app}`, "", table(requirements.map((q) => ({ id: q.id, priority: q.priority, area: q.area, title: q.title, requirement: q.text, evidence: q.evidence.storyId ?? `${q.evidence.file}${q.evidence.line ? `:${q.evidence.line}` : ""}` })), ["id", "priority", "area", "title", "requirement", "evidence"]),
            ...(personas?.length ? ["## Personas", "", ...personas.map((p) => `- ${p}`), ""] : []), ...(apiContracts?.length ? ["## API contracts", "", table(apiContracts)] : [])].join("\n");
        const p = writeDoc(ctxOf(root, app), "requirements", "requirements", { requirements, personas: personas ?? [], apiContracts: apiContracts ?? [] }, md);
        return done({ ok: true, app, message: `Saved ${requirements.length} requirements; every evidence citation was found.${reopenNote(root, app, 1)}`, files: [p.json, p.md], next: "qe_gate_approve gate 1" });
    }));
    server.registerTool("qe_plan_save", {
        title: "Save the test strategy and plan",
        description: "Needs Gate 1. Saves the risk-ranked plan: scenarios SC-<AREA>-NNN with level (Unit, Integration, E2E), priority and the requirements each covers; a written reason for any level left out. The server counts the scenarios itself. Writes plan.json/.md and strategy.json/.md.",
        inputSchema: z.object({
            app: appArg, root: rootArg,
            strategy: z.object({ objectives: z.array(z.string()).min(1), risks: z.array(z.object({ area: z.string(), risk: z.string(), level: z.enum(["high", "medium", "low"]) })).default([]), outOfScope: z.array(z.string()).default([]), entryCriteria: z.array(z.string()).default([]), exitCriteria: z.array(z.string()).default([]) }),
            scenarios: z.array(Scenario).min(1),
            skippedLevels: z.array(z.object({ level: z.enum(LEVELS), reason: z.string().min(10) })).default([])
        }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_plan_save", async ({ app, root: r, strategy, scenarios, skippedLevels }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 1, "qe_plan_save");
        const reqs = new Set((readDoc(root, app, "requirements", "requirements")?.requirements ?? []).map((q) => q.id));
        const errs = [], seen = new Set();
        for (const s of scenarios) {
            if (!SCENARIO_ID.test(s.id))
                errs.push(`${s.id}: ids are SC-<AREA>-NNN`);
            if (seen.has(s.id))
                errs.push(`duplicate scenario ${s.id}`);
            seen.add(s.id);
            const unknown = s.requirementIds.filter((id) => !reqs.has(id));
            if (unknown.length)
                errs.push(`${s.id}: unknown requirements ${unknown.join(", ")}`);
        }
        if (errs.length)
            fail(...errs);
        const c = ctxOf(root, app);
        const byLevel = Object.fromEntries(LEVELS.map((l) => [l, scenarios.filter((s) => s.level === l).length]));
        const st = writeDoc(c, "plan", "strategy", { ...strategy, levels: byLevel, skippedLevels });
        const md = [`# Test plan: ${app}`, "", `${scenarios.length} scenarios: ${LEVELS.map((l) => `${l} ${byLevel[l]}`).join(", ")}`, "", table(scenarios.map((s) => ({ ...s, requirementIds: s.requirementIds.join(", ") })), ["id", "area", "level", "priority", "risk", "title", "requirementIds"]),
            ...(skippedLevels.length ? ["## Levels left out", "", ...skippedLevels.map((x) => `- ${x.level}: ${x.reason}`), ""] : [])].join("\n");
        const p = writeDoc(c, "plan", "plan", { totalScenarios: scenarios.length, levels: byLevel, scenarios, skippedLevels }, md);
        return done({ ok: true, app, message: `Saved the plan: ${scenarios.length} scenarios.${reopenNote(root, app, 2)}`, files: [st.json, st.md, p.json, p.md], next: "qe_gate_approve gate 2" });
    }));
    server.registerTool("qe_design_save", {
        title: "Save designed test cases",
        description: "Needs Gate 2. Saves cases TC-<APP>-NNN, each linked to plan scenarios, with the component under test (file must exist), steps, expected result and oracle. mode merge (default) adds or replaces by id; replace writes only these. Writes test_cases.json/.md. Then the reviews (qe_review_save) and Gate 3.",
        inputSchema: z.object({ app: appArg, root: rootArg, cases: z.array(DesignCase).min(1), mode: z.enum(["merge", "replace"]).default("merge") }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_design_save", async ({ app, root: r, cases, mode }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 2, "qe_design_save");
        const scen = new Set((readDoc(root, app, "plan", "plan")?.scenarios ?? []).map((s) => s.id));
        const errs = [], seen = new Set();
        for (const k of cases) {
            if (!CASE_ID.test(k.id))
                errs.push(`${k.id}: ids are TC-<APP>-NNN (one app segment, so test results map back)`);
            if (seen.has(k.id))
                errs.push(`duplicate case ${k.id}`);
            seen.add(k.id);
            const unknown = k.planScenarioIds.filter((id) => !scen.has(id));
            if (unknown.length)
                errs.push(`${k.id}: scenarios not in the plan: ${unknown.join(", ")}`);
            const lines = linesOf(root, k.component.file);
            if (!lines)
                errs.push(`${k.id}: component file ${k.component.file} is not in the repository`);
            else if (k.component.line && k.component.line > lines.length)
                errs.push(`${k.id}: ${k.component.file} has ${lines.length} lines, not ${k.component.line}`);
        }
        if (errs.length)
            fail(...errs);
        const old = mode === "merge" ? readDoc(root, app, "design", "test_cases")?.cases ?? [] : [];
        const merged = [...old.filter((o) => !seen.has(o.id)), ...cases].sort((a, b) => a.id.localeCompare(b.id));
        const md = [`# Test cases: ${app}`, "", table(merged.map((k) => ({ id: k.id, level: k.level, type: k.type, priority: k.priority, scenarios: k.planScenarioIds.join(", "), component: `${k.component.file}${k.component.line ? `:${k.component.line}` : ""}`, title: k.title, expected: k.expected, oracle: k.oracle })))].join("\n");
        const p = writeDoc(ctxOf(root, app), "design", "test_cases", { cases: merged }, md);
        return done({ ok: true, app, message: `Saved ${cases.length} cases (${merged.length} in the design).${reopenNote(root, app, 3)}`, files: [p.json, p.md], next: "prompt agent-confidence-reviewer and agent-coverage-auditor, then qe_review_save kind design" });
    }));
    server.registerTool("qe_data_save", {
        title: "Save test data and fixtures",
        description: "Needs Gate 2. Saves synthetic fixtures (no real personal data; secrets are refused) keyed by id, for the cases' dataRefs. Writes fixtures.json/.md in 04-design.",
        inputSchema: z.object({ app: appArg, root: rootArg, fixtures: z.array(z.object({ id: z.string().min(1), description: z.string().min(3), kind: z.enum(["valid", "invalid", "boundary", "edge"]), data: z.unknown() })).min(1) }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_data_save", async ({ app, root: r, fixtures }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 2, "qe_data_save");
        const ids = new Set(fixtures.map((f) => f.id));
        if (ids.size !== fixtures.length)
            fail("fixture ids must be unique");
        const refs = (readDoc(root, app, "design", "test_cases")?.cases ?? []).flatMap((k) => k.dataRefs ?? []);
        const missing = [...new Set(refs.filter((x) => !ids.has(x)))];
        const p = writeDoc(ctxOf(root, app), "design", "fixtures", { fixtures }, [`# Fixtures: ${app}`, "", table(fixtures.map((f) => ({ id: f.id, kind: f.kind, description: f.description, data: "`" + JSON.stringify(f.data).slice(0, 120) + "`" })))].join("\n"));
        return done({ ok: true, app, message: `Saved ${fixtures.length} fixtures.${missing.length ? ` Cases name fixtures that are not saved: ${missing.join(", ")}.` : ""}${reopenNote(root, app, 3)}`, files: [p.json, p.md] });
    }));
    server.registerTool("qe_review_save", {
        title: "Save an independent review (confidence and coverage audit)",
        description: "Saves what the reviewer agents found (run prompts agent-confidence-reviewer and agent-coverage-auditor in a fresh context first). kind design reviews 04-design cases against the rubric source_proven 30, correct_target 25, expected_derivable 25, fixture_validity 20; kind code reviews generated tests: compilable 30, assertion_integrity 30, import_safety 20, traceability_present 20. Verdict: 100 APPROVED, 70+ REVISE, under 70 REJECT. Scores below 100 need flaws with path:line evidence and a fix. Audit verdicts COVERS, PARTIAL, MISSES. Merges by case id.",
        inputSchema: z.object({ app: appArg, root: rootArg, kind: z.enum(["design", "code"]), reviewer: z.string().min(2).describe("who reviewed: the agent or person"), items: z.array(ReviewItem).min(1) }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_review_save", async ({ app, root: r, kind, reviewer, items }) => {
        const root = resolveRoot(r);
        checkApp(app);
        const phase = kind === "design" ? "design" : "generation";
        requireGate(root, app, kind === "design" ? 2 : 3, `qe_review_save kind ${kind}`);
        const known = new Set((readDoc(root, app, "design", "test_cases")?.cases ?? []).map((k) => k.id));
        const errs = [];
        const sha = (id) => subjectSha(root, app, kind, id) ?? undefined; // what was reviewed: a later change voids it
        const conf = items.filter((i) => i.confidence).map((i) => ({ tc_id: i.id, ...i.confidence, subject_sha: sha(i.id) }));
        for (const i of items)
            if (!known.has(i.id))
                errs.push(`${i.id} is not a designed case`);
        // the rubric problems fail the save; a missing citation stays in the record as REJECT, the way the plugin shows it
        for (const c of checkDoc({ items: conf }, kind, root, true).items)
            for (const p of c.problems.filter((x) => !/cited evidence not found/.test(x)))
                errs.push(`${c.tc_id}: ${p}`);
        for (const c of conf)
            for (const d of Object.keys(c.scores))
                if (!(d in RUBRIC[kind]))
                    errs.push(`${c.tc_id}: ${d} is not a ${kind} dimension (${Object.keys(RUBRIC[kind]).join(", ")})`);
        if (errs.length)
            fail(...[...new Set(errs)]);
        const capture = { via: "mcp", reviewer, note: "MCP cannot prove which process wrote a review; the person checks the reviewer ran in a fresh context" };
        const c = ctxOf(root, app), files = [];
        if (conf.length) {
            const old = (readDoc(root, app, phase, "confidence")?.items ?? []).filter((x) => !conf.some((n) => n.tc_id === x.tc_id));
            const all = [...old, ...conf].sort((a, b) => a.tc_id.localeCompare(b.tc_id));
            const { items: checked, summary } = checkDoc({ items: all }, kind, root, true);
            const p = writeDoc(c, phase, "confidence", { kind, items: all, summary, _capture: capture }, [`# ${kind === "design" ? "Design" : "Code"} confidence: ${app}`, "", `${summary.count} reviewed · ${summary.approved} APPROVED · ${summary.revise} REVISE · ${summary.reject} REJECT · average ${summary.average} · evidence verified ${summary.evidence.verified}`, "", table(checked.map((x) => ({ case: x.tc_id, total: x.total, verdict: x.verdict, effective: x.effective, evidence: x.evidence, flaws: (x.flaws ?? []).map((f) => `${f.dimension}: ${f.evidence} — ${f.fix}`).join("<br>") || "-" })))].join("\n"));
            files.push(p.json, p.md);
        }
        const aud = items.filter((i) => i.audit).map((i) => ({ id: i.id, ...i.audit, subject_sha: sha(i.id) }));
        if (aud.length) {
            const old = (readDoc(root, app, phase, "audit")?.verdicts ?? []).filter((x) => !aud.some((n) => n.id === x.id));
            const all = [...old, ...aud].sort((a, b) => a.id.localeCompare(b.id));
            const p = writeDoc(c, phase, "audit", { kind, verdicts: all, _capture: capture }, [`# ${kind === "design" ? "Design" : "Code"} coverage audit: ${app}`, "", table(all.map((v) => ({ case: v.id, verdict: v.verdict, reason: v.reason, evidence: v.evidence ?? "-" })))].join("\n"));
            files.push(p.json, p.md);
        }
        if (!files.length)
            fail("each item needs a confidence or an audit block");
        const gate = kind === "design" ? 3 : 4;
        return done({ ok: true, app, message: `Saved the ${kind} review of ${items.length} cases by ${reviewer}.${reopenNote(root, app, gate)}`, files, next: `qe_gate_check gate ${gate}, then qe_gate_approve gate ${gate}` });
    }));
}
