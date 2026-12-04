// Created 2026-12-03 22:34 IST by agentic-qe-mcp 0.1.0.
// Live dashboard (SPEC-054, SPEC-065): the plugin's dashboard (vendor/dashboard-ui.ts) served by the MCP server for one
// run of one repository on 127.0.0.1. Overview, the six gates with their documents and live gate report, requirements,
// test cases, traceability, results, defects, evidence and activity (ledger plus the MCP progress log); documents can be
// edited and saved from the page, a ZIP of the run can be downloaded, and the page refreshes itself (server-sent events)
// when a file changes. Approvals never come from the page: an edit to an approved gate's documents turns it CHANGED and
// the person approves again through the gate form. Access: the link from qe_dashboard sets an HttpOnly cookie; saving
// also needs the per-start token from the page; other Hosts and Origins are refused (DNS rebinding, CSRF).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, watch, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, posix } from "node:path";
import * as z from "zod/v4";
import { PHASES, GATE_PHASES, HOOK_OWNED, findDoc, phaseOfPath, readJsonDoc, docItems } from "./vendor/layout.js";
import { collectTrace, frId, norm, overall, verdict, lowConfidencePasses } from "./vendor/trace.js";
import { esc, renderMarkdown, renderJsonDoc, parseCsv } from "./vendor/html.js";
import { buildZip } from "./vendor/zip.js";
import { PAGE_HTML, APP_CSS, APP_JS } from "./vendor/dashboard-ui.js";
import { isInside } from "./vendor/util.js";
import { buildCoverage, checkGate } from "./engine/coverage.js";
import { gateMarkdown } from "./engine/gates.js";
import { progressDir, readProgress } from "./engine/progress.js";
import { appendLedger, gateStatus, GATE_NAMES } from "./engine/state.js";
import { APP_RE, checkApp, findSecret, localIso, OUT, readDoc, resolveRoot } from "./engine/workspace.js";
import { loadWorkflows, progressOf } from "./engine/workflow.js";
import { actions } from "./engine/actions.js";
import { done, guarded, rootArg, ToolOut, WRITE } from "./tools/common.js";
const MAX_READ = 5 * 1024 * 1024, MAX_WRITE = 2 * 1024 * 1024, MAX_ZIP_FILE = 50 * 1024 * 1024;
/** A phase's documents: the plugin's slots this server writes (missing ones shown as not produced yet), then every
 *  other file the server saved in the phase folder (the .md/.json twins, scope, strategy...). Gate reports have their own card. */
const NOT_WRITTEN = new Set(["discovery.summary"]);
function phaseDocs(docsDir, app, p) {
    const entry = (key, file, abs) => {
        let s = null;
        try {
            s = statSync(abs);
        }
        catch { /* missing */ }
        const rel = `${p.dir}/${file}`;
        return { key, name: file, file, rel, path: `${docsRel(app)}/${rel}`, exists: !!s?.isFile(), size: s?.size ?? 0, mtime: s?.mtimeMs ?? 0 };
    };
    const docs = Object.entries(p.docs).filter(([k]) => !NOT_WRITTEN.has(`${p.id}.${k}`)).map(([k, file]) => entry(`${p.id}.${k}`, file, findDoc(docsDir, `${p.id}.${k}`)));
    const seen = new Set(docs.map((d) => d.file));
    let extra = [];
    try {
        extra = readdirSync(join(docsDir, p.dir)).filter((f) => /\.(json|md|csv)$/.test(f) && !seen.has(f) && !/^gate-\d-report\./.test(f)).sort();
    }
    catch { /* no folder yet */ }
    return docs.concat(extra.map((f) => entry(`${p.id}.${f}`, f, join(docsDir, p.dir, f))));
}
/** One step per pipeline stage, in the order the UI's PHASE_OF expects: the skill that produces it (workflows/qe-lifecycle.json). */
const PIPELINE = ["qe-start", "qe-discover", "qe-stories", "qe-requirements", "qe-plan", "qe-design", "qe-generate", "qe-execute", "qe-heal", "qe-trace", "qe-sign"];
const GATE_TOOL = ["qe-start", "qe-requirements", "qe-plan", "qe-design", "qe-generate", "qe-sign"];
const DOC_EXT = /\.(md|json|csv|txt|ya?ml)$/i, SRC_EXT = /\.(tsx?|jsx?|mjs|cjs|py|cs|java|kt|go|rb|php)$/i;
/** Written by the server (run state, ledger, gate reports, coverage, reviews): shown, never edited from the page. */
const SERVER_OWNED = /^(run\.json|ledger\.jsonl|coverage-map\.(json|md)|0[0-9]-[a-z-]+\/gate-[0-5]-report\.(md|json)|0[45]-(design|generation)\/(confidence|audit)\.(json|md))$/;
const IGNORE = /(^|\/)(node_modules|\.git|\.venv|venv|dist|build|out|bin|obj|target|coverage|\.next|__pycache__|\.pytest_cache|playwright-report|test-results)(\/|$)/;
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const kindOf = (p) => { const e = extname(p).toLowerCase(); return e === ".md" ? "md" : e === ".json" ? "json" : e === ".csv" ? "csv" : SRC_EXT.test(e) ? "code" : /^\.(png|jpe?g)$/.test(e) ? "image" : "other"; };
const pre = (s) => `<pre><code>${esc(s)}</code></pre>`;
const docsRel = (app) => `${OUT}/${app}`;
export const gateReportRel = (g) => `${PHASES.find((p) => p.gate === g).dir}/gate-${g}-report.md`;
/** Project-relative path with forward slashes, or null when it is absolute, has "..", a backslash or NUL. */
export function cleanRel(p) {
    if (typeof p !== "string" || !p || p.includes("\0") || p.includes("\\") || p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.split("/").includes(".."))
        return null;
    const n = posix.normalize(p).replace(/\/$/, "");
    return n === "." || n.startsWith("../") ? null : n;
}
/** Page markup for a document: Markdown (its metadata comment as a table), JSON as a readable document, CSV as a table, code as code. Always escaped. */
export function renderDoc(rel, text) {
    const ext = extname(rel).toLowerCase();
    if (ext === ".md") {
        const c = /^<!--\n([\s\S]*?)\n-->\n?/.exec(text);
        const meta = {};
        if (c)
            for (const l of c[1].split("\n")) {
                const m = /^\s*([\w-]+):\s*(.*)$/.exec(l);
                if (m)
                    meta[m[1]] = m[2];
            }
        const img = (src) => { const p = cleanRel(posix.join(posix.dirname(rel), src)); return /^[a-z][a-z0-9+.-]*:/i.test(src) || !p || !/\.(png|jpe?g)$/i.test(p) ? null : `/api/file?path=${encodeURIComponent(p)}`; };
        const r = renderMarkdown(c ? text.slice(c[0].length) : text, { img });
        const rows = Object.entries({ ...meta, ...r.meta }).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
        return (rows ? `<table class="meta">${rows}</table>` : "") + r.html;
    }
    if (ext === ".json") {
        try {
            const { _meta, ...rest } = JSON.parse(text);
            return renderJsonDoc(_meta ? { ...rest, _meta } : rest);
        }
        catch (e) {
            return `<p class="notice bad">Invalid JSON: ${esc(e.message)}</p>` + pre(text);
        }
    }
    if (ext === ".csv") {
        const [h = [], ...r] = parseCsv(text).slice(0, 2001);
        return `<div class="scroll"><table><thead><tr>${h.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${r.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    return pre(text);
}
/** Runs in a repository, newest first. */
const runsOf = (root) => {
    try {
        return readdirSync(join(root, OUT)).filter((a) => APP_RE.test(a) && existsSync(join(root, OUT, a, "run.json")))
            .sort((a, b) => statSync(join(root, OUT, b, "run.json")).mtimeMs - statSync(join(root, OUT, a, "run.json")).mtimeMs);
    }
    catch {
        return [];
    }
};
/** The plugin's gate states, from the MCP ledger: CHANGED is shown as REOPENED. */
const gateStates = (root, app) => {
    const g = gateStatus(root, app);
    return Object.fromEntries(Object.entries(g).map(([n, s]) => [n, { status: s.state === "CHANGED" ? "REOPENED" : s.state, timestamp: s.at, approver: s.approver }]));
};
/** PNG and JPEG files under 06-execution/evidence, relative to qe-output/<app>/. */
function evidenceOf(root, app) {
    const base = join(root, OUT, app), valid = [], invalid = [];
    const walk = (rel) => {
        let es = [];
        try {
            es = readdirSync(join(base, rel), { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const e of es) {
            const r = `${rel}/${e.name}`;
            if (e.isDirectory())
                walk(r);
            else if (/\.(png|jpe?g)$/i.test(e.name)) {
                const b = readFileSync(join(base, r)).subarray(0, 2);
                if ((b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0xff && b[1] === 0xd8))
                    valid.push(r);
                else
                    invalid.push({ path: r, reason: "not a PNG or JPEG file" });
            }
        }
    };
    walk("06-execution/evidence");
    return { valid: valid.sort(), invalid };
}
const running = new Map();
/** The full model the page renders (the plugin's /api/state shape). */
/** The plugin's summary has a `runs` map per report; this server's has one run's totals. Results show either. */
function execRunsOf(root, app, fromTrace) {
    if (fromTrace.length)
        return fromTrace;
    const s = readDoc(root, app, "execution", "summary");
    if (!s?.totals)
        return [];
    const reports = Array.isArray(s.reports) ? s.reports : [];
    return [{ file: reports.join(", ") || String(s.command ?? ""), label: `${s.runner ?? "run"}: ${reports.join(", ") || "no report written"}`, total: Number(s.totals.total ?? 0), passed: Number(s.totals.passed ?? 0), failed: Number(s.totals.failed ?? 0), skipped: Number(s.totals.skipped ?? 0), durationMs: Number(s.durationMs ?? 0), status: String(s.status ?? ""),
            failures: (Array.isArray(s.failures) ? s.failures : []).map((f) => ({ name: String(f?.testName ?? f?.name ?? ""), message: String(f?.failureMessage ?? f?.message ?? "") })) }];
}
/** Where the qe-lifecycle workflow stands: the page's next step and which pipeline skills are settled (done or skipped). */
function workflowOf(root, app) {
    const wf = loadWorkflows().get("qe-lifecycle");
    if (!wf)
        return null;
    const p = progressOf(root, app, wf);
    const settled = [...new Set(p.steps.map((s) => s.skill).filter((k) => !!k))].filter((k) => p.steps.filter((s) => s.skill === k).every((s) => s.state === "done" || s.state === "skipped"));
    return { current: p.current?.id ?? null, next: p.current?.skill ?? null, complete: !p.current, settled };
}
export function stateOf(root, app) {
    const t = collectTrace(root, app), docsDir = join(root, OUT, app), gates = gateStates(root, app);
    const caseReq = (c) => (c.story_id ? norm(frId(c.story_id)) : "");
    const cases = t.cases.map((c) => {
        const id = norm(c.tc_id);
        return { ...c, requirement: c.story_id, result: t.runs.get(id) ?? null, red: t.red.get(id) ?? null, healer: t.healer.get(id) ?? null, files: t.generated.get(id) ?? [], covered: t.covered.get(id) ?? null, fixture: t.fixtures.has(id), confidence: t.confidence.get(id) ?? {} };
    });
    const requirements = t.requirements.map((r) => { const mine = t.cases.filter((c) => caseReq(c) === norm(frId(r.id))); return { ...r, control: r.id, cases: mine.map((c) => c.tc_id), verdict: verdict(t, mine) }; });
    const defects = [...t.healer.values()].filter((d) => d.classification.toUpperCase() === "APPLICATION_DEFECT").map((d) => {
        const c = t.cases.find((x) => norm(x.tc_id) === norm(d.tc_id));
        return { tc_id: d.tc_id, scenario: c?.scenario, requirement: c?.story_id, root_cause: d.detail, evidence: d.evidence, fix: d.fix, severity: d.severity, test_file: d.file, message: t.runs.get(norm(d.tc_id))?.message };
    });
    const phases = PHASES.map((p) => ({
        id: p.id, dir: p.dir, title: p.title, gate: p.gate,
        docs: phaseDocs(docsDir, app, p)
    }));
    // the MCP progress log joins the ledger in Activity: every tool call, with its outcome
    const progress = readProgress(root, app, 300).map((e) => ({ time: String(e.at ?? ""), kind: `${actions.has(e.tool) ? "action" : "tool"} ${e.tool}`, detail: `${e.outcome}${e.gate !== undefined ? ` · gate ${e.gate}` : ""}${e.message ? ` · ${String(e.message).slice(0, 200)}` : ""}` }));
    const ledger = [...t.ledger, ...progress].sort((a, b) => a.time.localeCompare(b.time)).slice(-500);
    let coverage = null;
    try {
        const cov = buildCoverage(root, app);
        coverage = {
            inventory: { files: cov.inventory.files, tests: cov.inventory.tests, generated: cov.inventory.manifest, existing: Math.max(0, cov.inventory.files - cov.inventory.manifest), manual: Math.max(0, cov.inventory.withMarkers - cov.inventory.manifest) },
            validation: null, counts: checkGate(cov, 5).counts,
            checks: [1, 2, 3, 4, 5].map((g) => { const c = checkGate(cov, g); return { gate: g, ok: c.ok, gaps: c.gaps.slice(0, 8), more: Math.max(0, c.gaps.length - 8) }; })
        };
    }
    catch { /* no plan yet */ }
    return {
        app, mode: t.mode, generatedAt: localIso(), verdict: overall(t), trust: t.trust,
        meta: { version: t.version, commit: t.commit, scope: t.scope, frameworks: t.frameworks, levels: t.levels },
        pipeline: PIPELINE, coverage,
        gates: [0, 1, 2, 3, 4, 5].map((g) => ({ gate: g, name: GATE_NAMES[g], ...gates[g], cmd: GATE_TOOL[g], phrase: g === 0 ? `workflow_next app ${app} (step start)` : g === 5 ? `workflow_next app ${app} (step sign)` : `workflow_next app ${app} (step gate-${g})`, covers: (GATE_PHASES[g] ?? []).map((id) => PHASES.find((p) => p.id === id)?.title) })),
        reports: [0, 1, 2, 3, 4, 5].map((g) => { const rel = gateReportRel(g); return { gate: g, rel, path: `${docsRel(app)}/${rel}`, exists: existsSync(join(docsDir, rel)), missing: [], broken: [] }; }),
        evidence: evidenceOf(root, app), confidence: t.confidenceSummary, lowPasses: lowConfidencePasses(t),
        phases, requirements, stories: t.stories, cases, executions: execRunsOf(root, app, t.execRuns), workflow: workflowOf(root, app), defects, documents: t.documents,
        ledger, ledgerTotal: t.ledgerTotal + progress.length
    };
}
/** Starts (or reuses) the dashboard for a root and shows `app` (default: the newest run). Port 0 picks a free one. */
export async function startDashboard(rootArg, port = Number(process.env.AGENTIC_QE_MCP_DASHBOARD_PORT ?? 4180), app) {
    const root = realpathSync(rootArg);
    const old = running.get(root);
    if (old) {
        if (app)
            old.app = checkApp(app);
        return { url: `http://127.0.0.1:${old.port}/?key=${old.key}`, port: old.port, reused: true, app: old.app };
    }
    const key = randomBytes(32).toString("hex");
    const d = { server: undefined, port: 0, key, app: app ? checkApp(app) : runsOf(root)[0] ?? "", close: () => undefined };
    const appName = () => d.app || runsOf(root)[0] || "";
    const manifestFiles = (a) => new Set(docItems(readJsonDoc(findDoc(join(root, OUT, a), "generation.manifest")), "files")
        .map((f) => cleanRel(String(typeof f === "string" ? f : f?.path ?? "").replace(/^\.\//, ""))).filter((x) => !!x));
    /** Why a file may not be edited from the page, or null when it may. */
    const editError = (rel, a) => {
        if (!a)
            return "no run";
        if (rel.startsWith("results/"))
            return "test results are read-only";
        if (rel.startsWith(docsRel(a) + "/")) {
            const inner = rel.slice(docsRel(a).length + 1);
            if (SERVER_OWNED.test(inner) || HOOK_OWNED.test(rel))
                return "written by the server (run state, ledger, gate reports, coverage, reviews)";
            return DOC_EXT.test(rel) ? null : "file type is not editable";
        }
        if (SRC_EXT.test(rel))
            return !manifestFiles(a).has(rel) ? "not listed in the generation manifest" : gateStatus(root, a)[4].state !== "PENDING" && gateStatus(root, a)[4].state !== "REJECTED" ? null : "Gate 4 must be approved before test sources can be edited";
        return `only documents under ${OUT}/<app>/ are editable`;
    };
    /** Real path of a readable file: inside qe-output/<app>/, results/, test-results/ or the generation manifest. */
    const locate = (p, a) => {
        const rel = cleanRel(p);
        if (!rel || !a)
            return { err: "bad path", status: 400 };
        const ok = [docsRel(a), "results", "test-results"].some((b) => rel === b || rel.startsWith(b + "/")) || (SRC_EXT.test(rel) && !/(^|\/)\./.test(rel) && manifestFiles(a).has(rel));
        if (!ok)
            return { err: `path is outside ${OUT}/<app>/ and results/`, status: 403 };
        let real;
        try {
            real = realpathSync(join(root, rel));
        }
        catch {
            return { err: "not found", status: 404 };
        }
        if (!isInside(root, real))
            return { err: "path escapes the repository", status: 403 };
        if (!statSync(real).isFile())
            return { err: "not a file", status: 404 };
        return { real, rel };
    };
    const walk = (dirRel, out = [], depth = 0) => {
        let es = [];
        try {
            es = readdirSync(join(root, dirRel), { withFileTypes: true });
        }
        catch {
            return out;
        }
        for (const e of es.sort((x, y) => x.name.localeCompare(y.name))) {
            const rel = `${dirRel}/${e.name}`;
            if (e.isSymbolicLink() || e.name === "node_modules" || e.name.endsWith(".tmp"))
                continue;
            if (e.isDirectory()) {
                if (depth < 8)
                    walk(rel, out, depth + 1);
            }
            else if (e.isFile() && out.length < 3000) {
                const s = statSync(join(root, rel));
                out.push({ path: rel, size: s.size, mtime: s.mtimeMs });
            }
        }
        return out;
    };
    const runFiles = (a) => [...(a ? walk(docsRel(a)) : []), ...walk("results")];
    // ---- responses
    const head = (extra = {}) => ({ "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "X-Frame-Options": "DENY", ...extra });
    const send = (res, status, body, type, extra = {}) => { res.writeHead(status, head({ "Content-Type": type, ...extra })); res.end(body); };
    const json = (res, status, v) => send(res, status, JSON.stringify(v), "application/json; charset=utf-8");
    const fail = (res, status, error, extra = {}) => json(res, status, { error, ...extra });
    const readBody = (req) => new Promise((ok, no) => {
        const parts = [];
        let n = 0;
        req.on("data", (c) => { n += c.length; if (n > MAX_WRITE + 4096) {
            no(new Error("too large"));
            req.destroy();
        }
        else
            parts.push(c); });
        req.on("end", () => ok(Buffer.concat(parts).toString("utf-8")));
        req.on("error", no);
    });
    function putFile(res, raw) {
        let b;
        try {
            b = JSON.parse(raw);
        }
        catch {
            return fail(res, 400, "body must be JSON");
        }
        const a = appName();
        if (typeof b?.content !== "string" || typeof b?.baseSha !== "string")
            return fail(res, 400, "path, content and baseSha are required");
        if (Buffer.byteLength(b.content) > MAX_WRITE)
            return fail(res, 413, "file is larger than 2 MB");
        const rel = cleanRel(b.path);
        if (!rel)
            return fail(res, 400, "bad path");
        const why = editError(rel, a);
        if (why)
            return fail(res, 403, why);
        const loc = locate(rel, a);
        if ("err" in loc)
            return fail(res, loc.status === 404 ? 404 : 403, loc.err === "not found" ? "only existing files can be edited" : loc.err);
        if (loc.real !== join(root, rel))
            return fail(res, 403, "linked paths cannot be edited");
        const secret = findSecret(b.content);
        if (secret)
            return fail(res, 422, `not saved: the content looks like it contains a ${secret}`);
        const cur = sha(readFileSync(loc.real));
        if (cur !== b.baseSha)
            return fail(res, 409, "the file changed on disk since you opened it", { sha: cur });
        if (extname(rel).toLowerCase() === ".json") {
            try {
                JSON.parse(b.content);
            }
            catch (e) {
                return fail(res, 422, `invalid JSON: ${e.message}`);
            }
        }
        const before = gateStatus(root, a);
        writeFileSync(loc.real, b.content);
        const sum = sha(readFileSync(loc.real));
        const isDoc = rel.startsWith(docsRel(a) + "/"), phase = isDoc ? phaseOfPath(rel.slice(docsRel(a).length + 1)) : null;
        const gate = phase ? Number(Object.keys(GATE_PHASES).find((g) => GATE_PHASES[Number(g)].includes(phase))) : isDoc ? NaN : 4;
        appendLedger(root, a, { event: "doc_edit", ...(Number.isInteger(gate) ? { gate } : {}), detail: { file: rel, sha256: sum, phase, source: "dashboard" } });
        const after = gateStatus(root, a);
        json(res, 200, { sha: sum, reopened: [0, 1, 2, 3, 4, 5].filter((g) => after[g].state === "CHANGED" && before[g].state !== "CHANGED") });
    }
    function getFile(res, p, asRender) {
        const a = appName(), loc = locate(p, a);
        if ("err" in loc)
            return fail(res, loc.status, loc.err);
        const { real, rel } = loc, size = statSync(real).size;
        if (size > MAX_READ)
            return fail(res, 413, "file is larger than 5 MB");
        const data = readFileSync(real);
        if (kindOf(rel) === "image") {
            const png = data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), jpg = data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
            if (asRender || !(png && /\.png$/i.test(rel) || jpg && /\.jpe?g$/i.test(rel)))
                return fail(res, 415, "only PNG or JPEG images can be shown");
            return send(res, 200, data, png ? "image/png" : "image/jpeg");
        }
        if (data.includes(0))
            return fail(res, 415, "binary file");
        const text = data.toString("utf-8");
        if (asRender)
            return json(res, 200, { path: rel, kind: kindOf(rel), sha: sha(data), html: renderDoc(rel, text) });
        const why = editError(rel, a);
        json(res, 200, { path: rel, kind: kindOf(rel), content: text, sha: sha(data), size, mtime: statSync(real).mtimeMs, editable: why === null, reason: why });
    }
    function zip(res) {
        const a = appName(), entries = [];
        for (const f of runFiles(a)) {
            if (f.size > MAX_ZIP_FILE)
                continue;
            const loc = locate(f.path, a);
            if ("real" in loc)
                entries.push({ name: f.path, data: readFileSync(loc.real), mtime: new Date(f.mtime) });
        }
        send(res, 200, buildZip(entries), "application/zip", { "Content-Disposition": `attachment; filename="${a || "qe"}-qe-run.zip"` });
    }
    // ---- change stream: watchers where the platform has them, and a poll that always runs (Windows, network folders)
    const clients = new Set(), watchers = [];
    let pending = new Set(), debounce;
    const poke = (paths) => {
        paths.forEach((p) => pending.size < 50 && pending.add(p));
        clearTimeout(debounce);
        debounce = setTimeout(() => { const msg = `event: change\ndata: ${JSON.stringify({ paths: [...pending] })}\n\n`; pending = new Set(); for (const c of clients)
            c.write(msg); }, 250);
    };
    for (const dir of [join(root, OUT), progressDir(root)]) {
        try {
            if (existsSync(dir)) {
                const w = watch(dir, { recursive: true }, (_e, f) => { if (f && !String(f).endsWith(".tmp"))
                    poke([String(f).replace(/\\/g, "/")]); });
                w.on("error", () => undefined);
                watchers.push(w);
            }
        }
        catch { /* polled below */ }
    }
    try {
        const w = watch(root, { recursive: true }, (_e, f) => { const p = String(f ?? "").replace(/\\/g, "/"); if (p && !p.endsWith(".tmp") && !IGNORE.test(p) && !p.startsWith(OUT + "/"))
            poke([p]); });
        w.on("error", () => undefined);
        watchers.push(w);
    }
    catch { /* polled below */ }
    const signature = () => runFiles(appName()).map((f) => `${f.path}:${f.size}:${f.mtime}`).join("|");
    let lastSig = signature();
    const poller = setInterval(() => { const s = signature(); if (s !== lastSig) {
        lastSig = s;
        poke(["*"]);
    } }, 1500);
    const beat = setInterval(() => { for (const c of clients)
        c.write(": ping\n\n"); }, 20000);
    poller.unref();
    beat.unref();
    // ---- routing
    const cookieOk = (req) => {
        for (const m of (req.headers.cookie ?? "").matchAll(/(?:^|;\s*)aqe_dash_(\d+)=([0-9a-f]+)/g))
            if (Number(m[1]) === d.port && same(m[2], key))
                return true;
        return false;
    };
    const deny = (res) => send(res, 403, "<!doctype html><meta charset=utf-8><title>QE dashboard</title><h1>Not signed in</h1><p>Call the <code>qe_dashboard</code> tool again and open the link it returns.</p>", "text/html; charset=utf-8");
    async function route(req, res) {
        const host = req.headers.host ?? "";
        if (host !== `127.0.0.1:${d.port}` && host !== `localhost:${d.port}`)
            return send(res, 421, "wrong host", "text/plain");
        if (req.headers.origin !== undefined && req.headers.origin !== `http://${host}`)
            return fail(res, 403, "bad origin");
        const url = new URL(req.url ?? "/", `http://${host}`), method = req.method ?? "GET";
        if (method !== "GET" && method !== "PUT")
            return fail(res, 405, "method not allowed");
        const k = url.searchParams.get("key");
        if (method === "GET" && url.pathname === "/" && k !== null) {
            if (!same(k, key))
                return deny(res);
            return send(res, 303, "", "text/plain", { Location: "/", "Set-Cookie": `aqe_dash_${d.port}=${key}; HttpOnly; SameSite=Strict; Path=/` });
        }
        if (!cookieOk(req))
            return deny(res);
        if (method === "PUT") {
            if (!same(String(req.headers["x-qe-token"] ?? ""), key))
                return fail(res, 403, "missing page token");
            if (url.pathname !== "/api/file")
                return fail(res, 404, "not found");
            const body = await readBody(req).catch(() => null);
            return body === null ? fail(res, 413, "request body is larger than 2 MB") : putFile(res, body);
        }
        const q = url.searchParams.get("path");
        switch (url.pathname) {
            case "/": return send(res, 200, PAGE_HTML.replace("__TOKEN__", key), "text/html; charset=utf-8");
            case "/app.js": return send(res, 200, APP_JS, "text/javascript; charset=utf-8");
            case "/app.css": return send(res, 200, APP_CSS, "text/css; charset=utf-8");
            case "/api/runs": return json(res, 200, { app: appName(), runs: runsOf(root) });
            case "/api/state": return appName() ? json(res, 200, stateOf(root, appName())) : fail(res, 404, "no run in this repository yet: call qe_start");
            case "/api/tree": {
                const a = appName();
                return json(res, 200, { app: a, files: runFiles(a).map((f) => ({ ...f, kind: kindOf(f.path), editable: editError(f.path, a) === null })) });
            }
            case "/api/file": return getFile(res, q, false);
            case "/api/render": return getFile(res, q, true);
            case "/api/gate-report": {
                const g = Number(url.searchParams.get("gate")), a = appName();
                if (!Number.isInteger(g) || g < 0 || g > 5 || !a)
                    return fail(res, 400, "gate must be 0-5");
                const s = gateStatus(root, a)[g], rel = `${docsRel(a)}/${gateReportRel(g)}`;
                const md = gateMarkdown(a, g, s.state === "PENDING" ? "PENDING (live check)" : `${s.state} (live check)`, s.approver ?? "nobody yet", g ? checkGate(buildCoverage(root, a), g) : null, s.withGaps);
                return json(res, 200, { gate: g, path: rel, html: renderDoc(rel, md) });
            }
            case "/api/download.zip": return zip(res);
            case "/api/events":
                res.writeHead(200, head({ "Content-Type": "text/event-stream", Connection: "keep-alive" }));
                res.write("retry: 2000\n: connected\n\n");
                clients.add(res);
                req.on("close", () => clients.delete(res));
                return;
            default: return fail(res, 404, "not found");
        }
    }
    d.server = createServer((req, res) => { route(req, res).catch((e) => { if (!res.headersSent)
        fail(res, 500, e.message);
    else
        res.end(); }); });
    for (let p = port, tries = 0;; p = p ? p + 1 : 0, tries++) {
        try {
            await new Promise((ok, bad) => { d.server.once("error", bad); d.server.listen(p, "127.0.0.1", () => { d.server.off("error", bad); ok(); }); });
            break;
        }
        catch (e) {
            if (e.code !== "EADDRINUSE" || tries >= 10) {
                clearInterval(poller);
                clearInterval(beat);
                watchers.forEach((w) => w.close());
                throw e;
            }
        }
    }
    d.port = d.server.address().port;
    d.close = () => { clearInterval(poller); clearInterval(beat); clearTimeout(debounce); watchers.forEach((w) => w.close()); clients.forEach((c) => c.end()); d.server.close(); };
    d.server.unref();
    running.set(root, d);
    return { url: `http://127.0.0.1:${d.port}/?key=${key}`, port: d.port, reused: false, app: d.app };
}
export function stopDashboards() { for (const [k, d] of running) {
    d.close();
    running.delete(k);
} }
export function registerDashboard(server) {
    server.registerTool("qe_dashboard", {
        title: "Open the live dashboard",
        description: "Starts the live QE dashboard on 127.0.0.1 for one run of the repository (or returns the one already running, switched to `app`) and returns its link. The page shows the overview and release verdict, the six gates with their documents and a live gate report, requirements, test cases, traceability, results, defects, evidence and activity (ledger and progress log). The person can edit and save run documents there (an edit to an approved gate turns it CHANGED; approve it again with qe_gate_approve) and download the run as a ZIP. The page cannot approve gates.",
        inputSchema: z.object({ root: rootArg, app: z.string().optional().describe("Run to show (default: the newest)"), port: z.number().int().min(0).max(65535).optional().describe("Default 4180 (AGENTIC_QE_MCP_DASHBOARD_PORT); 0 picks a free port") }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_dashboard", async ({ root: r, app, port }) => {
        const root = resolveRoot(r);
        const d = await startDashboard(root, port, app);
        return done({ ok: true, app: d.app, message: `Dashboard ${d.reused ? "already running" : "started"} on 127.0.0.1:${d.port} for ${d.app || "(no run yet)"}. Open: ${d.url}`, files: [], data: { url: d.url, port: d.port } });
    }));
}
