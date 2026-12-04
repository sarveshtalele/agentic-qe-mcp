// agentic-qe-mcp: copied from the plugin's skills/building-qe-dashboard/scripts/build-trace-report.ts. Changes: documents,
// run.json and ledger.jsonl live in qe-output/<app>/; gate states and trust come from the MCP ledger (engine/state.ts);
// cases link to requirements through their plan scenarios when they carry no story id.
// Run data for the live dashboard: reads every phase document of qe-output/<app>/, the results/ folder and the ledger,
// and returns one normalized model: requirements, stories, cases with their generated files, RED and final results,
// healer diagnoses and traceability, plus executions and ledger events. Stdlib only.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { localIso, OUT } from "../engine/workspace.js";
import { gateStatus, verifyLedger } from "../engine/state.js";
import { PHASES, DOC_KEYS, findDoc, docRel, readJsonDoc, docItems, normalizeCase, normalizeRequirement, phaseOfPath } from "./layout.js";
import { parseJUnitXml, caseIdOf } from "./parse-junit.js";
import { checkDoc } from "./confidence.js";
export const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_LEDGER_ROWS = 500;
export { caseIdOf };
/** Control ID of the functional requirement behind a requirement or story ID: US-CALC-001 -> FR-CALC-001 (FR- kept). */
export const frId = (id) => (/^FR-/i.test(id) ? id : id.replace(/^(US|REQ|R)-/i, "FR-").replace(/^(?!FR-)/, "FR-"));
const readText = (f) => {
    try {
        return statSync(f).isFile() && statSync(f).size <= MAX_INPUT_BYTES ? readFileSync(f, "utf-8") : null;
    }
    catch {
        return null;
    }
};
export const norm = (id) => String(id ?? "").replace(/_/g, "-").toUpperCase();
/** JUnit messages arrive XML-encoded; decode for display (escaped again on output). */
const unxml = (s) => String(s ?? "").replace(/&#10;/g, "\n").replace(/&#13;/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const text = (v) => (v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "object" ? Object.values(v).filter((x) => typeof x !== "object").join(" · ") || JSON.stringify(v) : String(v));
const fileOf = (p) => p.replace(/^results[\\/]/, "");
/** Reads every phase's output for <app> under <root>. Missing or malformed files are simply absent. */
export function collectTrace(root, app) {
    const docs = join(root, OUT, app);
    const j = (key) => readJsonDoc(findDoc(docs, key));
    const confidence = new Map(), confidenceSummary = {};
    const strict = existsSync(join(docs, "run.json"));
    for (const [kind, key] of [["design", "design.confidence"], ["code", "generation.confidence"]]) {
        const doc = j(key);
        if (!doc)
            continue;
        const { items, summary } = checkDoc(doc, kind, root, strict);
        confidenceSummary[kind] = { ...summary, stamp: typeof doc.evidence_checked === "string" ? doc.evidence_checked : undefined };
        for (const it of items) {
            const id = norm(it.tc_id);
            confidence.set(id, { ...confidence.get(id), [kind]: it });
        }
    }
    const design = j("design.cases") ?? {};
    // MCP cases name plan scenarios, not stories: link each to the first requirement of its first scenario
    const scenarioReq = new Map(docItems(j("plan.plan"), "scenarios").filter((s) => s?.id && Array.isArray(s.requirementIds) && s.requirementIds.length).map((s) => [String(s.id), String(s.requirementIds[0])]));
    const cases = docItems(design, "cases").map((raw) => {
        const c = normalizeCase(raw);
        if (c && !c.story_id && Array.isArray(raw?.planScenarioIds))
            c.story_id = raw.planScenarioIds.map((id) => scenarioReq.get(String(id))).find(Boolean);
        return c;
    }).filter((c) => !!c);
    const ids = new Set(cases.map((c) => norm(c.tc_id)));
    const sentence = (s) => `As a ${s.role ?? s.actor ?? "?"}, I want to ${s.action ?? "?"}${s.benefit ? ` so that ${s.benefit}` : ""}`;
    const stories = docItems(design, "stories").filter((s) => s?.id).map((s) => ({
        id: String(s.id), role: s.role ?? s.actor, action: s.action, benefit: s.benefit, priority: s.priority,
        acceptance: (Array.isArray(s.acceptance) ? s.acceptance : Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria : []).map(text), text: sentence(s)
    }));
    const requirements = docItems(j("requirements.requirements"), "requirements").map(normalizeRequirement).filter((r) => !!r);
    const fixtures = new Set();
    const fx = readText(findDoc(docs, "design.fixtures"));
    if (fx)
        for (const m of fx.matchAll(/tc[_-][a-z0-9]+[_-]\d{3,}/gi))
            fixtures.add(norm(m[0]));
    const generated = new Map();
    for (const f of docItems(j("generation.manifest"), "files")) {
        const p = typeof f === "string" ? f : String(f?.path ?? "");
        const id = norm((typeof f === "object" && (f?.caseId ?? f?.tc_id)) || caseIdOf(p));
        if (p && ids.has(id))
            generated.set(id, [...(generated.get(id) ?? []), p]);
    }
    // results/ at the project root is where qe-execute writes; red-*.xml is the greenfield RED baseline
    const red = new Map(), runs = new Map();
    for (const dir of [join(root, "results"), join(docs, "06-execution", "results"), join(docs, "results")]) {
        let files = [];
        try {
            files = readdirSync(dir).filter((f) => f.endsWith(".xml")).sort();
        }
        catch {
            continue;
        }
        for (const f of files) {
            const t = readText(join(dir, f));
            if (!t)
                continue;
            const parsed = parseJUnitXml(t);
            for (const c of parsed.cases) {
                const id = norm(c.caseId);
                if (!ids.has(id))
                    continue;
                const fail = parsed.failures.find((x) => x.testName === c.testName && x.className === c.className);
                (/^red-/i.test(f) ? red : runs).set(id, { status: c.status, file: f, message: fail ? unxml(fail.failureMessage) : undefined, durationMs: c.durationMs });
            }
        }
    }
    const healer = new Map();
    for (const d of docItems(j("healing.log"), "diagnoses")) {
        const tc = d?.tc_id ?? d?.caseId;
        if (tc)
            healer.set(norm(tc), { tc_id: String(tc), classification: String(d.classification ?? ""), detail: text(d.root_cause ?? d.rootCause), evidence: text(d.evidence) || undefined, fix: text(d.suggested_app_fix ?? d.suggestedFix ?? d.fix) || undefined, severity: d.severity, file: d.test_file ?? d.testFile });
    }
    const covered = new Map();
    for (const e of docItems(j("traceability.matrix"), "entries"))
        for (const id of Array.isArray(e?.testCaseIds) ? e.testCaseIds : [])
            covered.set(norm(id), !!e.covered);
    const ex = j("execution.summary");
    const execRuns = Object.entries(ex?.runs && typeof ex.runs === "object" ? ex.runs : {}).map(([file, r]) => ({
        file: fileOf(file), label: r?.label, total: Number(r?.total ?? 0), passed: Number(r?.passed ?? 0), failed: Number(r?.failed ?? 0), skipped: Number(r?.skipped ?? 0),
        durationMs: Number(r?.durationMs ?? 0), status: String(r?.status ?? ""),
        failures: (Array.isArray(r?.failures) ? r.failures : []).map((x) => ({ name: String(x?.testName ?? x?.name ?? ""), message: unxml(x?.failureMessage ?? x?.message ?? "") }))
    }));
    // every phase document that exists, in workflow order
    const documents = [];
    const walk = (dir) => {
        let entries = [];
        try {
            entries = readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            const p = join(dir, e.name);
            if (e.isDirectory()) {
                if (!/^(evidence|results|node_modules)$/.test(e.name))
                    walk(p);
                continue;
            }
            if (!/\.(md|json|csv)$/.test(e.name) || /\.meta\.json$/.test(e.name))
                continue;
            const rel = relative(docs, p).replace(/\\/g, "/");
            const phase = PHASES.find((x) => x.id === phaseOfPath(rel));
            let size = 0;
            try {
                size = statSync(p).size;
            }
            catch {
                continue;
            }
            documents.push({ name: rel, stage: phase?.title ?? "Other", kind: e.name.slice(e.name.lastIndexOf(".") + 1), size });
        }
    };
    walk(docs);
    const ledger = [];
    let ledgerTotal = 0;
    const lt = readText(join(docs, "ledger.jsonl"));
    if (lt)
        for (const line of lt.split("\n")) {
            let r;
            try {
                r = JSON.parse(line);
            }
            catch {
                continue;
            }
            ledgerTotal++;
            const kind = String(r.event ?? "event"), d = r.detail && typeof r.detail === "object" ? r.detail : {};
            const detail = r.event === "gate" ? `Gate ${r.gate} ${r.decision}${r.approver ? ` by ${r.approver}` : ""}${r.withGaps ? ` with gaps: ${r.withGaps}` : ""}`
                : r.event === "run_started" ? `run started for ${app} (${d.mode ?? "?"})`
                    : r.event === "doc_edit" ? `edited ${d.file} in the dashboard`
                        : Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v && typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ");
            ledger.push({ time: String(r.at ?? ""), kind, detail });
        }
    let run = {};
    try {
        run = JSON.parse(readFileSync(join(docs, "run.json"), "utf-8"));
    }
    catch { /* no run state */ }
    const lv = j("plan.plan")?.levels;
    const intake = j("intake.manifest") ?? {};
    const meta = design._meta ?? intake._meta ?? intake.metadata ?? {};
    const fw = intake.frameworks;
    const qe = existsSync(join(docs, "run.json"));
    const chk = qe ? verifyLedger(root, app) : null;
    return {
        app, mode: String(run.mode ?? intake.mode ?? meta.mode ?? "unknown"), generatedAt: localIso(),
        qe, trust: chk ? (chk.ok ? { trusted: true } : { trusted: false, reason: `the ledger check failed at entry ${chk.brokenAt}: ${chk.reason}` }) : { trusted: false, reason: "no run state: qe-output/<app>/run.json is missing" },
        version: String(meta.created_by ?? "agentic-qe"), commit: String(meta.source_commit ?? intake.sourceCommit ?? "none"),
        scope: text(intake.scope_note ?? intake.scope), frameworks: Array.isArray(fw) ? fw.map(String) : fw && typeof fw === "object" ? Object.values(fw).filter((x) => typeof x === "string") : [],
        docs: Object.fromEntries(DOC_KEYS.map((k) => [k, existsSync(findDoc(docs, k))])),
        gates: qe ? Object.fromEntries(Object.entries(gateStatus(root, app)).filter(([, g]) => g.state !== "PENDING").map(([n, g]) => [n, { decision: g.state, timestamp: g.at ?? "" }])) : {}, reports: [], stories, requirements,
        levels: lv && typeof lv === "object" && !Array.isArray(lv) ? Object.fromEntries(Object.entries(lv).map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) && (v.note || v.description || v.scope) ? `${v.skipped === true ? "Skipped: " : ""}${text(v.note ?? v.description ?? v.scope)}` : text(v)])) : {},
        cases, fixtures, generated, red, runs, healer, covered, execRuns, confidence, confidenceSummary, documents,
        ledger: ledger.slice(-MAX_LEDGER_ROWS), ledgerTotal
    };
}
export function verdict(t, cs) {
    if (!cs.length)
        return "NO TESTS";
    const st = cs.map((c) => t.runs.get(norm(c.tc_id))?.status);
    if (st.includes("FAIL"))
        return "FAILED";
    if (st.every((s) => s === "PASS"))
        return "PASSED";
    return st.some((s) => s) ? "PARTLY RUN" : "NOT RUN";
}
/** Case IDs that passed but whose review is low confidence (REJECT or under 70): a pass that proves little, so not counted as verified. */
export function lowConfidencePasses(t) {
    return [...t.runs.entries()].filter(([id, r]) => { const c = t.confidence.get(id); return r.status === "PASS" && (c?.design?.low || c?.code?.low); }).map(([id]) => id);
}
/** Overall run verdict, same rule as the plugin's sign-off: PASS needs at least one executed test, no failures and no low-confidence passes. */
export function overall(t) {
    const st = [...t.runs.values()].map((r) => r.status);
    const failed = st.filter((s) => s === "FAIL").length;
    if (!st.length)
        return { verdict: "INCONCLUSIVE", reason: "no executed test results yet" };
    if (failed) {
        const low = lowConfidencePasses(t).length;
        return { verdict: "FAIL", reason: `${failed} of ${st.length} executed test cases failed${low ? `; ${low} passing case${low === 1 ? "" : "s"} low confidence` : ""}` };
    }
    const low = lowConfidencePasses(t).length;
    if (low)
        return { verdict: "INCONCLUSIVE", reason: `${low} passing test case${low === 1 ? "" : "s"} ha${low === 1 ? "s" : "ve"} low confidence from the independent review, so the pass is not verified` };
    const notRun = t.cases.length - st.length;
    return { verdict: "PASS", reason: `${st.filter((s) => s === "PASS").length} of ${st.length} executed test cases passed${notRun ? `; ${notRun} not run` : ""}` };
}
/** Phase document path relative to docs/qe/<app>/ (re-exported for the dashboard). */
export { docRel };
