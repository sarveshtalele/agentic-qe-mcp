// Created 2026-12-03 22:13 IST by agentic-qe-mcp 0.1.0.
// Build and release phases (SPEC-044, 045, 034): qe_tests_save (generate and heal), qe_tests_execute, qe_heal_save,
// qe_trace, qe_sync, qe_sign. Test files are written only after the person consents through the client's form; the
// test command runs without a shell, from an allowlist, after consent.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import * as z from "zod/v4";
import { markersOf, readTestFile, scanTests, summarize, TEST_FILE } from "../vendor/inventory.js";
import { parseJUnitXml, parseTrx } from "../vendor/parse-junit.js";
import { isInside } from "../vendor/util.js";
import { buildCoverage, checkGate, gateCheckText } from "../engine/coverage.js";
import { recordGate } from "../engine/gates.js";
import { table } from "../engine/markdown.js";
import { appendLedger, ctxOf, gateStatus, requireGate, requireRun } from "../engine/state.js";
import { appRel, checkApp, fail, findSecret, inside, phaseRel, readDoc, relOf, resolveRoot, writeDoc, writeFile } from "../engine/workspace.js";
import { appArg, ask, ConsentForm, done, gateOut, guarded, rootArg, ToolOut, WRITE, WRITE_ONCE } from "./common.js";
const PLACEHOLDER = /\bTODO\b|\bFIXME\b|^\s*assert\s+True\s*$|expect\(\s*true\s*\)\.toBe\(\s*true\s*\)|assert\.ok\(\s*true\s*\)|Assert\.True\(\s*true\s*\)/m;
/** Checks one test file the model wrote. Returns the problems; empty when it may be saved. */
function checkTestFile(root, f, designed) {
    const errs = [], p = f.path.replace(/\\/g, "/");
    if (/^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)/.test(p))
        errs.push(`${p}: give a path relative to the root, without ..`);
    if (/^(docs|qe-output|node_modules|\.git|\.qe)\//.test(p))
        errs.push(`${p}: tests go in the project's test folders, not under docs/, qe-output/ or dependencies`);
    if (!TEST_FILE.test(basename(p)))
        errs.push(`${p}: the name is not a test file name the runners find (*.test.ts, *.spec.js, test_*.py, *Tests.cs ...)`);
    const markers = markersOf(f.content).map((m) => m.toUpperCase().replace(/_/g, "-"));
    if (!markers.length)
        errs.push(`${p}: the first 15 lines need a "CASE_ID: TC-..." comment naming the cases it implements`);
    const want = new Set(f.caseIds), have = new Set(markers);
    for (const id of want)
        if (!have.has(id))
            errs.push(`${p}: caseIds lists ${id} but the CASE_ID comment does not`);
    for (const id of have) {
        if (!want.has(id))
            errs.push(`${p}: CASE_ID ${id} is not in caseIds`);
        if (!designed.has(id))
            errs.push(`${p}: ${id} is not a designed case`);
    }
    for (const id of want)
        if (!f.content.toLowerCase().includes(id.toLowerCase().replace(/-/g, "_")) && !f.content.includes(id))
            errs.push(`${p}: no test is named after ${id} (name it tc_<app>_<nnn>_... so results map back)`);
    if (PLACEHOLDER.test(f.content))
        errs.push(`${p}: has a TODO/FIXME or an assertion that is always true`);
    const secret = findSecret(f.content);
    if (secret)
        errs.push(`${p}: contains a ${secret}`);
    return errs;
}
const WIN = process.platform === "win32";
/**
 * The JavaScript entry of a package's bin in the repository's own node_modules, run with this Node. Same on macOS,
 * Linux and Windows: no npx, no .cmd shim, no shell (SPEC-064).
 */
export function localBin(root, pkg, bin) {
    const dir = join(root, "node_modules", ...pkg.split("/"));
    let manifest;
    try {
        manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf-8"));
    }
    catch {
        return fail(`${pkg} is not installed in the repository: run its install (npm install) first`);
    }
    const rel = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.[bin];
    if (!rel)
        fail(`${pkg} has no "${bin}" command`);
    return join(dir, rel);
}
/** argv and extra environment per runner; every one writes JUnit XML (TRX for dotnet) under results/. */
function commandFor(runner, files, root) {
    const node = (pkg, bin, args) => ({ cmd: process.execPath, args: [localBin(root, pkg, bin), ...args] });
    switch (runner) {
        case "node-test": return { cmd: process.execPath, args: ["--test", "--test-reporter=spec", "--test-reporter-destination=stdout", "--test-reporter=junit", "--test-reporter-destination=results/node-test.xml", ...files], env: {} };
        case "vitest": return { ...node("vitest", "vitest", ["run", "--reporter=default", "--reporter=junit", "--outputFile.junit=results/vitest.xml", ...files]), env: {} };
        case "jest": return { ...node("jest", "jest", ["--ci", "--reporters=default", "--reporters=jest-junit", ...files]), env: { JEST_JUNIT_OUTPUT_DIR: "results", JEST_JUNIT_OUTPUT_NAME: "jest.xml" } };
        case "playwright": return { ...node("@playwright/test", "playwright", ["test", "--reporter=list,junit,html", ...files]), env: { PLAYWRIGHT_JUNIT_OUTPUT_FILE: "results/playwright.xml", PLAYWRIGHT_HTML_OUTPUT_DIR: "results/playwright-report", PLAYWRIGHT_HTML_REPORT: "results/playwright-report", PLAYWRIGHT_HTML_OPEN: "never" } };
        case "pytest": return { cmd: WIN ? "python" : "python3", args: ["-m", "pytest", "--junitxml=results/pytest.xml", ...files], env: {} };
        case "maven": return { cmd: WIN ? "mvn.cmd" : "mvn", args: ["-q", "test"], env: {} };
        case "gradle": return { cmd: existsSync(join(root, WIN ? "gradlew.bat" : "gradlew")) ? join(root, WIN ? "gradlew.bat" : "gradlew") : WIN ? "gradle.bat" : "gradle", args: ["test"], env: {} };
        case "dotnet": return { cmd: "dotnet", args: ["test", "--logger", "trx;LogFileName=dotnet.trx", "--results-directory", "results"], env: {} };
    }
}
/**
 * Windows runs .cmd and .bat files only through cmd.exe. That needs a shell, so every argument must be plain (no
 * spaces or shell characters); the runners above pass only fixed words there.
 */
const needsShell = (cmd) => WIN && /\.(cmd|bat)$/i.test(cmd);
const SAFE_ARG = /^[\w@%+=:,./\\-]+$/;
function run(root, cmd, args, env, timeoutMs) {
    return new Promise((done) => {
        const t0 = Date.now();
        let out = "", timedOut = false;
        // a parent node --test sets NODE_TEST_CONTEXT, which turns the child's reporters off: the run must stand alone
        const { NODE_TEST_CONTEXT: _, ...base } = process.env;
        const shell = needsShell(cmd);
        if (shell && ![cmd, ...args].every((x) => SAFE_ARG.test(x)))
            return done({ code: null, out: "refused: an argument has spaces or shell characters, which cmd.exe would interpret", ms: 0, timedOut: false });
        const child = spawn(shell ? `"${cmd}"` : cmd, args, { cwd: root, env: { ...base, CI: "1", ...env }, shell, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        const keep = (b) => { out = (out + b.toString()).slice(-200_000); };
        child.stdout.on("data", keep);
        child.stderr.on("data", keep);
        const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs);
        child.on("error", (e) => { clearTimeout(timer); done({ code: null, out: `${out}\n${e.message}`, ms: Date.now() - t0, timedOut }); });
        child.on("close", (code) => { clearTimeout(timer); done({ code, out, ms: Date.now() - t0, timedOut }); });
    });
}
/** JUnit/TRX reports written at or after `since`: results/*.xml|trx and the build tools' report folders. */
function reportsSince(root, since) {
    const dirs = ["results", "target/surefire-reports", "build/test-results/test"];
    const out = [];
    for (const d of dirs) {
        const abs = join(root, d);
        if (!existsSync(abs))
            continue;
        for (const n of readdirSync(abs).filter((n) => /\.(xml|trx)$/i.test(n))) {
            const f = join(abs, n), st = statSync(f);
            if (!st.isFile() || st.mtimeMs < since - 1000)
                continue;
            const xml = readFileSync(f, "utf-8");
            out.push({ path: `${d}/${n}`, report: n.toLowerCase().endsWith(".trx") ? parseTrx(xml) : parseJUnitXml(xml) });
        }
    }
    return out;
}
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
export function registerBuild(server) {
    server.registerTool("qe_tests_save", {
        title: "Write generated or healed test files",
        description: "Needs Gate 3 (generate) or Gate 4 (heal). Writes test files the model generated, after the person consents through a form. Each file: a test file name, a `CASE_ID: TC-...` comment in its first 15 lines naming exactly the designed cases it implements, tests named tc_<app>_<nnn>_..., no TODO or always-true assertions, no secrets. An existing test the run did not generate is never overwritten. Heal mode needs a qe_heal_save entry per case and must keep the assertion count. Updates 05-generation/manifest.",
        inputSchema: z.object({
            app: appArg, root: rootArg, mode: z.enum(["generate", "heal"]).default("generate"),
            files: z.array(z.object({ path: z.string().describe("relative to the root, in the project's test folder"), content: z.string().min(20), caseIds: z.array(z.string()).min(1), framework: z.string().optional() })).min(1).max(50)
        }),
        outputSchema: ToolOut, annotations: WRITE_ONCE
    }, guarded("qe_tests_save", async ({ app, root: r, mode, files }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        files = files.map((f) => ({ ...f, path: f.path.replace(/\\/g, "/") })); // one path form on every OS, so the manifest matches
        requireGate(root, app, mode === "heal" ? 4 : 3, `qe_tests_save mode ${mode}`);
        const designed = new Set((readDoc(root, app, "design", "test_cases")?.cases ?? []).map((k) => k.id));
        const manifest = readDoc(root, app, "generation", "manifest")?.files ?? [];
        const inManifest = new Set(manifest.map((m) => m.path));
        const healed = new Set((readDoc(root, app, "healing", "audit_log")?.entries ?? []).map((e) => e.caseId));
        const errs = [];
        for (const f of files) {
            errs.push(...checkTestFile(root, f, designed));
            let abs;
            try {
                abs = inside(root, f.path);
            }
            catch (e) {
                errs.push(...(e.reasons ?? [String(e)]));
                continue;
            }
            const exists = existsSync(abs);
            if (mode === "generate" && exists && !inManifest.has(f.path))
                errs.push(`${f.path} already exists and this run did not generate it: existing tests are never overwritten`);
            if (mode === "heal") {
                if (!inManifest.has(f.path))
                    errs.push(`${f.path} is not a generated test of this run`);
                for (const id of f.caseIds)
                    if (!healed.has(id))
                        errs.push(`${f.path}: save the diagnosis of ${id} with qe_heal_save first`);
                const before = exists ? readTestFile(root, abs)?.assertions ?? 0 : 0;
                const after = (f.content.match(/\bassert\b|\bexpect\s*\(|\bAssert\.|\bassert[A-Z][A-Za-z]*\s*\(|\.should\b/g) ?? []).length;
                if (after < before)
                    errs.push(`${f.path}: healing removes assertions (${before} to ${after}); fix the test, do not weaken it`);
            }
        }
        if (errs.length)
            fail(...errs);
        const lines = files.map((f) => `  ${f.path}  (${f.caseIds.join(", ")}, ${f.content.split("\n").length} lines)${existsSync(join(root, f.path)) ? "  [replaces]" : "  [new]"}`);
        const { answer, pending } = ask(ctx, `tests-${mode}`, [`Write ${files.length} ${mode === "heal" ? "healed" : "generated"} test file(s) for ${app}?`, ...lines, `Also updates ${phaseRel(app, "generation")}/manifest.json and .md`].join("\n"), ConsentForm);
        if (pending)
            return pending;
        if (!answer.consent)
            return done({ ok: false, app, message: "The person did not consent: no file was written.", files: [] });
        for (const f of files)
            writeFile(root, f.path, f.content.endsWith("\n") ? f.content : f.content + "\n");
        const written = new Set(files.map((f) => f.path));
        const all = [...manifest.filter((m) => !written.has(m.path)), ...files.map((f) => ({ path: f.path, caseIds: f.caseIds, framework: f.framework ?? readTestFile(root, join(root, f.path))?.framework ?? "unknown" }))].sort((a, b) => a.path.localeCompare(b.path));
        const out = [...written];
        if (mode === "generate") {
            const p = writeDoc(ctxOf(root, app), "generation", "manifest", { files: all }, [`# Generated tests: ${app}`, "", table(all.map((m) => ({ file: m.path, framework: m.framework, cases: m.caseIds.join(", ") })))].join("\n"));
            out.push(p.json, p.md);
        }
        appendLedger(root, app, { event: mode === "heal" ? "tests_healed" : "tests_generated", detail: { files: [...written] } });
        return done({ ok: true, app, message: `Wrote ${files.length} test file(s).${mode === "generate" && gateStatus(root, app)[4].state === "CHANGED" ? " Gate 4 was approved before and is now CHANGED." : ""}`, files: out, next: mode === "heal" ? "qe_tests_execute again" : "code reviews (qe_review_save kind code), then qe_gate_approve gate 4" });
    }));
    server.registerTool("qe_tests_execute", {
        title: "Run the tests",
        description: "Needs Gate 4. Runs one allowed runner (no shell; node --test, vitest, jest, playwright, pytest, maven, gradle, dotnet) after the person consents to the exact command, waits up to 15 minutes, reads the JUnit/TRX reports it wrote and maps each test to its case by the tc_<app>_<nnn> name. Writes 06-execution/summary.json/.md.",
        inputSchema: z.object({ app: appArg, root: rootArg, runner: z.enum(["node-test", "vitest", "jest", "playwright", "pytest", "maven", "gradle", "dotnet"]), files: z.array(z.string()).default([]).describe("test files to run; default: the generated files in the manifest (node-test, vitest, jest, playwright, pytest)"), timeoutSec: z.number().int().min(10).max(900).default(900) }),
        outputSchema: ToolOut, annotations: WRITE_ONCE
    }, guarded("qe_tests_execute", async ({ app, root: r, runner, files, timeoutSec }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 4, "qe_tests_execute");
        const manifest = readDoc(root, app, "generation", "manifest")?.files ?? [];
        const perFile = !["maven", "gradle", "dotnet"].includes(runner);
        const list = perFile ? (files.length ? files : manifest.map((m) => m.path)) : [];
        for (const f of list) {
            if (f.startsWith("-"))
                fail(`${f}: a file name cannot start with -`);
            inside(root, f);
            if (!existsSync(join(root, f)))
                fail(`${f} does not exist`);
        }
        const { cmd, args, env } = commandFor(runner, list, root);
        const shown = [cmd === process.execPath ? "node" : cmd, ...args.map((a) => (a.startsWith(root) ? relOf(root, a) : a))].join(" ");
        const { answer, pending } = ask(ctx, "execute", `Run this command in ${root}?\n\n  ${shown}${Object.keys(env).length ? `\n  env: ${Object.entries(env).map(([k, v]) => `${k}=${v}`).join(" ")}` : ""}\n\nTimeout ${timeoutSec}s. Writes results/ and ${phaseRel(app, "execution")}/summary.json and .md.`, ConsentForm);
        if (pending)
            return pending;
        if (!answer.consent)
            return done({ ok: false, app, message: "The person did not consent: nothing was run.", files: [] });
        writeFile(root, "results/.keep", "");
        const started = Date.now();
        const res = await run(root, cmd, args, env, timeoutSec * 1000);
        const reports = reportsSince(root, started);
        const cases = reports.flatMap((x) => x.report.cases);
        const designed = new Set((readDoc(root, app, "design", "test_cases")?.cases ?? []).map((k) => k.id));
        const byCase = new Map();
        for (const c of cases)
            if (c.caseId && designed.has(c.caseId))
                byCase.set(c.caseId, byCase.get(c.caseId) === "FAIL" || c.status === "FAIL" ? "FAIL" : c.status === "SKIPPED" && byCase.has(c.caseId) ? byCase.get(c.caseId) : c.status);
        const totals = { total: cases.length, passed: cases.filter((c) => c.status === "PASS").length, failed: cases.filter((c) => c.status === "FAIL").length, skipped: cases.filter((c) => c.status === "SKIPPED").length };
        const status = res.timedOut ? "TIMEOUT" : !reports.length ? "INCONCLUSIVE" : totals.failed ? "FAIL" : "PASS";
        const body = {
            runner, command: shown, exitCode: res.code, durationMs: res.ms, status, totals, reports: reports.map((x) => x.path),
            htmlReport: runner === "playwright" && existsSync(join(root, "results/playwright-report/index.html")) ? "results/playwright-report/index.html" : undefined,
            cases: [...byCase].map(([caseId, st]) => ({ caseId, status: st })),
            tests: cases.map((c) => ({ testName: c.testName, className: c.className, caseId: c.caseId, status: c.status, durationMs: c.durationMs })),
            failures: reports.flatMap((x) => x.report.failures).slice(0, 100),
            notRun: [...designed].filter((id) => !byCase.has(id)),
            outputTail: res.out.slice(-4000)
        };
        const md = [`# Execution: ${app}`, "", `**${status}** · \`${shown}\` · exit ${res.code} · ${Math.round(res.ms / 1000)}s`, "", `Tests ${totals.total} · passed ${totals.passed} · failed ${totals.failed} · skipped ${totals.skipped}`, "", ...(body.htmlReport ? [`HTML report: \`${body.htmlReport}\` (open with \`npx playwright show-report results/playwright-report\`)`, ""] : []),
            table(body.cases.map((c) => ({ case: c.caseId, status: c.status }))), ...(body.notRun.length ? ["", `Designed cases with no result: ${body.notRun.join(", ")}`] : []),
            ...(body.failures.length ? ["", "## Failures", "", ...body.failures.map((f) => `- **${f.testName}**: ${f.failureMessage.split("\n")[0].slice(0, 300)}`)] : []), "", "## Output (tail)", "", "```", body.outputTail.slice(-2000), "```"].join("\n");
        const p = writeDoc(ctxOf(root, app), "execution", "summary", body, md);
        appendLedger(root, app, { event: "tests_executed", detail: { runner, status, ...totals } });
        return done({ ok: status === "PASS", app, message: `${status}: ${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped; ${byCase.size} of ${designed.size} designed cases have a result.${!reports.length ? " No JUnit report was written: check the runner is installed and the output tail." : ""}`, files: [p.json, p.md, ...body.reports], next: totals.failed ? "prompt agent-defect-diagnostician, qe_heal_save, then qe_tests_save mode heal" : "qe_trace", data: { status, ...totals, notRun: body.notRun.length } });
    }));
    server.registerTool("qe_heal_save", {
        title: "Save a failure diagnosis",
        description: "Needs Gate 4. Records why each failed test failed: test-defect (the test is wrong: heal it with qe_tests_save mode heal), app-defect (a real bug: report it, never weaken the test), flaky or environment. Appends to 07-healing/audit_log.json/.md.",
        inputSchema: z.object({ app: appArg, root: rootArg, entries: z.array(z.object({ caseId: z.string(), file: z.string(), classification: z.enum(["test-defect", "app-defect", "flaky", "environment"]), rootCause: z.string().min(10), evidence: z.string().min(3).describe("path:line or the failure message"), fix: z.string().min(5).describe("the change to the test, or the bug report for an app defect") })).min(1) }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_heal_save", async ({ app, root: r, entries }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 4, "qe_heal_save");
        const failed = new Set((readDoc(root, app, "execution", "summary")?.cases ?? []).filter((c) => c.status === "FAIL").map((c) => c.caseId));
        const unknown = entries.filter((e) => !failed.has(e.caseId)).map((e) => e.caseId);
        if (unknown.length)
            fail(`no failed result for ${unknown.join(", ")} in the last execution`);
        const old = readDoc(root, app, "healing", "audit_log")?.entries ?? [];
        const all = [...old, ...entries.map((e) => ({ ...e, at: new Date().toISOString() }))];
        const p = writeDoc(ctxOf(root, app), "healing", "audit_log", { entries: all }, [`# Healing log: ${app}`, "", table(all.map((e) => ({ case: e.caseId, file: e.file, classification: e.classification, cause: e.rootCause, fix: e.fix })))].join("\n"));
        const bugs = entries.filter((e) => e.classification === "app-defect").length;
        return done({ ok: true, app, message: `Saved ${entries.length} diagnoses${bugs ? `; ${bugs} are application defects: report them, the tests stay as they are` : ""}.`, files: [p.json, p.md], next: "qe_tests_save mode heal for test defects, then qe_tests_execute" });
    }));
    server.registerTool("qe_trace", {
        title: "Build the traceability matrix",
        description: "Requirement -> scenario -> case -> test file -> result, by code from the saved documents. Writes 08-traceability/matrix.json/.md.",
        inputSchema: z.object({ app: appArg, root: rootArg }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_trace", async ({ app, root: r }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 4, "qe_trace");
        const cov = buildCoverage(root, app);
        const rows = cov.requirements.map((q) => {
            const sc = cov.scenarios.filter((s) => s.requirementIds.includes(q.id));
            const cs = cov.cases.filter((c) => c.scenarioIds.some((id) => sc.some((s) => s.id === id)));
            const ts = cov.tests.filter((t) => t.markers.some((m) => cs.some((c) => c.id === m)));
            const res = cs.map((c) => cov.results[c.id] ?? "NOT RUN");
            return { requirement: q.id, priority: q.priority, scenarios: sc.map((s) => s.id), cases: cs.map((c) => c.id), tests: ts.map((t) => t.path), results: res, status: !cs.length ? "UNCOVERED" : res.every((x) => x === "PASS") ? "VERIFIED" : res.some((x) => x === "FAIL") ? "FAILING" : "PARTIAL" };
        });
        const critical = rows.filter((x) => /^P[01]$/.test(x.priority));
        const body = { rows, summary: { requirements: rows.length, verified: rows.filter((x) => x.status === "VERIFIED").length, critical: critical.length, criticalCovered: critical.filter((x) => x.cases.length).length } };
        const p = writeDoc(ctxOf(root, app), "traceability", "matrix", body, [`# Traceability: ${app}`, "", `${body.summary.verified} of ${rows.length} requirements verified · critical (P0/P1) covered ${body.summary.criticalCovered}/${body.summary.critical}`, "", table(rows.map((x) => ({ ...x, scenarios: x.scenarios.join(", "), cases: x.cases.join(", "), tests: x.tests.join("<br>"), results: x.results.join(", ") })))].join("\n"));
        return done({ ok: body.summary.criticalCovered === body.summary.critical, app, message: `${body.summary.verified}/${rows.length} requirements verified; P0/P1 covered ${body.summary.criticalCovered}/${body.summary.critical}.`, files: [p.json, p.md], next: "qe_sign (the signer runs it)" });
    }));
    server.registerTool("qe_sync", {
        title: "Sync the manifest with the test files on disk",
        description: "Needs Gate 3. Re-reads every test file: adds files that carry designed CASE_IDs but are missing from the manifest, drops manifest entries whose file is gone, and reports manual tests added since the run started. Writes 05-generation/manifest and qe-output/<app>/sync-report.",
        inputSchema: z.object({ app: appArg, root: rootArg }),
        outputSchema: ToolOut, annotations: WRITE
    }, guarded("qe_sync", async ({ app, root: r }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 3, "qe_sync");
        const run = requireRun(root, app);
        const designed = new Set((readDoc(root, app, "design", "test_cases")?.cases ?? []).map((k) => k.id));
        const manifest = readDoc(root, app, "generation", "manifest")?.files ?? [];
        const inv = scanTests(root);
        const sum = summarize(inv, { caseIds: designed, manifest: new Set(manifest.map((m) => m.path)), runStartedMs: Date.parse(run.started_at) || null });
        const gone = manifest.filter((m) => !existsSync(join(root, m.path))).map((m) => m.path);
        const added = inv.files.filter((f) => sum.markedNotInManifest.includes(f.path)).map((f) => ({ path: f.path, caseIds: f.markers.filter((m) => designed.has(m)), framework: f.framework }));
        const files = [...manifest.filter((m) => !gone.includes(m.path)), ...added].sort((a, b) => a.path.localeCompare(b.path));
        const out = [];
        if (gone.length || added.length) {
            const p = writeDoc(ctxOf(root, app), "generation", "manifest", { files }, [`# Generated tests: ${app}`, "", table(files.map((m) => ({ file: m.path, framework: m.framework, cases: m.caseIds.join(", ") })))].join("\n"));
            out.push(p.json, p.md);
        }
        const rep = writeDoc(ctxOf(root, app), "app", "sync-report", { inventory: sum, added: added.map((a) => a.path), removed: gone });
        out.push(rep.json, rep.md);
        return done({ ok: true, app, message: `${inv.files.length} test files: ${sum.generated} generated, ${sum.existing} existing, ${sum.manual} manual. Manifest ${added.length} added, ${gone.length} removed.${gone.length || added.length ? " Gate 4 is reopened if it was approved." : ""}`, files: out, data: { ...sum } });
    }));
    server.registerTool("qe_sign", {
        title: "Release sign-off (Gate 5)",
        description: "Needs Gate 4. Checks the release: every designed case has a result, no failing test, P0/P1 requirements traced. Then the signer (a person, through the form, never the model) approves or rejects. Writes 09-release/signoff.json/.md with an SHA-256 integrity block over the tests, results and gate reports, and the Gate 5 ledger entry.",
        inputSchema: z.object({ app: appArg, root: rootArg, role: z.enum(["QE Lead", "Platform Admin"]).default("QE Lead") }),
        outputSchema: ToolOut, annotations: WRITE_ONCE
    }, guarded("qe_sign", async ({ app, root: r, role }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireGate(root, app, 4, "qe_sign");
        const cov = buildCoverage(root, app), c5 = checkGate(cov, 5);
        const summary = readDoc(root, app, "execution", "summary"), matrix = readDoc(root, app, "traceability", "matrix");
        const blockers = [...c5.gaps];
        if (!summary)
            blockers.push("no execution summary: run qe_tests_execute");
        else if (summary.totals?.failed)
            blockers.push(`${summary.totals.failed} test(s) failed in the last run: heal or report them, then run again`);
        if (!matrix)
            blockers.push("no traceability matrix: run qe_trace");
        else if (matrix.summary.criticalCovered < matrix.summary.critical)
            blockers.push(`P0/P1 requirements without cases: ${matrix.summary.critical - matrix.summary.criticalCovered}`);
        if (blockers.length)
            return done({ ok: false, app, message: `The release cannot be signed yet:\n- ${blockers.join("\n- ")}`, files: [], gate: gateOut(c5) });
        const gaps = Object.entries(gateStatus(root, app)).filter(([, s]) => s.withGaps).map(([g, s]) => `Gate ${g}: ${s.withGaps}`);
        const { answer, pending } = ask(ctx, "gate5", `${gateCheckText(c5)}\nExecution: ${summary.status}, ${summary.totals.passed}/${summary.totals.total} passed\nTraceability: ${matrix.summary.verified}/${matrix.summary.requirements} requirements verified${gaps.length ? `\nApproved with gaps earlier:\n${gaps.map((g) => `- ${g}`).join("\n")}` : ""}\n\nSign off the release of ${app} as ${role}?`, z.object({ decision: z.enum(["approve", "reject"]).meta({ title: "Decision" }), approver: z.string().meta({ title: "Signer name" }) }));
        if (pending)
            return pending;
        if (answer.approver.trim().length < 2)
            fail("the signer name is required");
        const signer = answer.approver.trim();
        if (answer.decision === "reject")
            return done({ ok: false, app, message: `Release rejected by ${signer}.`, files: recordGate(ctxOf(root, app), 5, "REJECTED", signer, c5) });
        const integrity = [];
        const add = (rel) => { const abs = resolve(root, rel); if (isInside(root, abs) && existsSync(abs) && statSync(abs).isFile())
            integrity.push({ path: relOf(root, abs), sha256: sha256(readFileSync(abs)) }); };
        for (const t of cov.tests)
            add(t.path);
        for (const rp of summary.reports ?? [])
            add(rp);
        add(`${appRel(app)}/ledger.jsonl`); // the ledger as it stands before the Gate 5 entry
        for (const d of readdirSync(join(root, appRel(app)), { recursive: true }))
            if (/gate-\d-report\.json$/.test(d) || /summary\.json$|matrix\.json$/.test(d))
                add(`${appRel(app)}/${d}`);
        const body = { signer, role, decision: "APPROVED", metrics: { ...summary.totals, casesWithResult: Object.keys(cov.results).length, designedCases: cov.cases.length, requirementsVerified: matrix.summary.verified, requirements: matrix.summary.requirements }, gapsAccepted: gaps, integrity, integrityRoot: sha256(integrity.map((i) => `${i.path}:${i.sha256}`).join("\n")) };
        const md = [`# Release sign-off: ${app}`, "", `- **signer**: ${signer} (${role})`, `- **decision**: APPROVED`, `- **tests**: ${summary.totals.passed}/${summary.totals.total} passed, ${summary.totals.failed} failed`, `- **cases with a result**: ${body.metrics.casesWithResult}/${body.metrics.designedCases}`, `- **requirements verified**: ${matrix.summary.verified}/${matrix.summary.requirements}`, ...(gaps.length ? ["", "## Gaps accepted at earlier gates", "", ...gaps.map((g) => `- ${g}`)] : []), "", "## Integrity (SHA-256)", "", `Root: \`${body.integrityRoot}\``, "", table(integrity.map((i) => ({ file: i.path, sha256: `\`${i.sha256}\`` })))].join("\n");
        const p = writeDoc(ctxOf(root, app), "release", "signoff", body, md);
        const files = [p.json, p.md, ...recordGate(ctxOf(root, app), 5, "APPROVED", signer, c5)];
        return done({ ok: true, app, message: `Release signed off by ${signer} (${role}). Integrity root ${body.integrityRoot.slice(0, 16)}...`, files, gate: gateOut(c5), next: "done" });
    }));
}
export { checkTestFile, commandFor };
