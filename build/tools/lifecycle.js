// Created 2026-12-03 21:58 IST by agentic-qe-mcp 0.1.0.
// Run lifecycle tools: qe_start (gate 0), qe_discover, qe_gate_check, qe_gate_approve (gates 1-4), qe_status, qe_doctor.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as z from "zod/v4";
import { scanRepository } from "../vendor/scan-repo.js";
import { scanTests } from "../vendor/inventory.js";
import { PHASES } from "../vendor/layout.js";
import { gateCheckText, writeCoverage } from "../engine/coverage.js";
import { recordGate } from "../engine/gates.js";
import { appendLedger, ctxOf, gateStatus, GATE_NAMES, readRun, requireRun, verifyLedger } from "../engine/state.js";
import { appRel, checkApp, fail, localIso, OUT, phaseRel, resolveRoot, VERSION, writeDoc, writeFile } from "../engine/workspace.js";
import { appArg, ask, done, GateForm, gateOut, guarded, RO, rootArg, ToolOut, WRITE, WRITE_ONCE } from "./common.js";
const FRAMEWORKS = ["playwright", "vitest", "jest", "node-test", "pytest", "junit", "nunit", "xunit", "mstest"];
/** Runners the repository declares: scan-repo's list plus node's built-in runner from package.json scripts. */
export function detectRunners(root) {
    const scan = scanRepository(root);
    const out = new Set(scan.testRunners.map((r) => (r === "dotnet test" ? "mstest" : r)));
    try {
        const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf-8"));
        if (Object.values(pkg.scripts ?? {}).some((s) => /\bnode\b[^&|;]*--test\b/.test(String(s))))
            out.add("node-test");
    }
    catch { /* no package.json */ }
    if (scan.languages.includes("Python"))
        out.add("pytest");
    return [...out];
}
/** The next step after each saved document, as the plugin's "Suggests next command" lines. */
export function nextStep(root, app) {
    const run = readRun(root, app);
    if (!run)
        return `qe_start (app ${app})`;
    const g = gateStatus(root, app);
    const has = (phase, name) => existsSync(join(root, phaseRel(app, phase), `${name}.json`));
    if (g[0].state !== "APPROVED")
        return "qe_start: Gate 0 is not approved";
    if (!has("discovery", "architecture"))
        return "qe_discover, then prompt qe-requirements (brownfield) or qe-stories (greenfield)";
    if (run.mode === "greenfield" && !has("requirements", "user_stories"))
        return "prompt qe-stories, then qe_stories_save";
    if (!has("requirements", "requirements"))
        return "prompt qe-requirements, then qe_requirements_save";
    if (g[1].state !== "APPROVED")
        return "qe_gate_approve gate 1";
    if (!has("plan", "plan"))
        return "prompt qe-plan, then qe_plan_save";
    if (g[2].state !== "APPROVED")
        return "qe_gate_approve gate 2";
    if (!has("design", "test_cases"))
        return "prompt qe-design, then qe_design_save";
    if (g[3].state !== "APPROVED")
        return "reviews (prompt agent-confidence-reviewer and agent-coverage-auditor, then qe_review_save), then qe_gate_approve gate 3";
    if (!has("generation", "manifest"))
        return "prompt qe-generate, then qe_tests_save";
    if (g[4].state !== "APPROVED")
        return "code reviews (qe_review_save kind code), then qe_gate_approve gate 4";
    if (!has("execution", "summary"))
        return "prompt qe-execute, then qe_tests_execute";
    if (!has("traceability", "matrix"))
        return "qe_trace (qe-heal first if tests failed)";
    if (g[5].state !== "APPROVED")
        return "qe_sign (the signer runs it)";
    return "done: the release is signed off";
}
export function registerLifecycle(server) {
    server.registerTool("qe_start", {
        title: "Start a QE run (Gate 0: Intake)",
        description: "Opens a run for an application: detects greenfield or brownfield, scope and frameworks, shows the intake to the person and asks them to approve Gate 0. Creates qe-output/<app>/ only after that approval. Same as the plugin's /qe-start.",
        inputSchema: z.object({
            app: appArg, root: rootArg,
            mode: z.enum(["auto", "greenfield", "brownfield"]).default("auto").describe("auto: brownfield when code or tests exist"),
            scope: z.enum(["full-stack", "api", "ui", "unit"]).default("full-stack"),
            frameworks: z.array(z.enum(FRAMEWORKS)).optional().describe("Default: the runners the repository declares")
        }),
        outputSchema: ToolOut,
        annotations: WRITE_ONCE
    }, guarded("qe_start", async ({ app, root: r, mode, scope, frameworks }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        if (readRun(root, app))
            fail(`a run for ${app} already exists in ${OUT}/${app}; use qe_status`);
        const scan = scanRepository(root);
        const realMode = mode === "auto" ? scan.mode : mode;
        const fw = frameworks?.length ? frameworks : detectRunners(root);
        const paths = [`${appRel(app)}/run.json`, `${appRel(app)}/ledger.jsonl`, `${phaseRel(app, "intake")}/scope.json`, `${phaseRel(app, "intake")}/scope.md`, `${phaseRel(app, "intake")}/manifest.json`, `${phaseRel(app, "intake")}/manifest.md`, `${phaseRel(app, "intake")}/gate-0-report.json`, `${phaseRel(app, "intake")}/gate-0-report.md`];
        const summary = [`Gate 0 (Intake) for ${app}`, `Root: ${root}`, `Mode: ${realMode} (${scan.sourceFileCount} source files, ${scan.testFileCount} test files)`, `Scope: ${scope}`, `Frameworks: ${fw.join(", ") || "none detected"}`, "Boundary: non-test source files are read-only; tests go in test folders; outputs go in qe-output/.", "Approving creates:", ...paths.map((p) => `  ${p}`)].join("\n");
        const { answer, pending } = ask(ctx, "gate0", summary, GateForm);
        if (pending)
            return pending;
        if (answer.approver.trim().length < 2)
            fail("the approver name is required");
        if (answer.decision === "reject")
            return done({ ok: false, app, message: `Gate 0 rejected by ${answer.approver}: nothing was created.`, files: [] });
        const run = { app, mode: realMode, scope, frameworks: fw, source: root, started_at: localIso(), run_id: `${localIso().replace(/[-:]/g, "").slice(0, 15)}-${randomBytes(3).toString("hex")}` };
        writeFile(root, `${appRel(app)}/run.json`, JSON.stringify(run, null, 2) + "\n");
        const c = ctxOf(root, app);
        appendLedger(root, app, { event: "run_started", detail: { mode: realMode, scope, frameworks: fw, server: `agentic-qe-mcp ${VERSION}` } });
        const files = [];
        const s = writeDoc(c, "intake", "scope", { app, mode: realMode, scope, frameworks: fw, scan, boundaryRules: ["Non-test source files are read-only", "Generated tests go in the project's test folders, never under docs/ or qe-output/", "Every document is JSON with a Markdown twin under qe-output/<app>/", "Gates 0-5 need a person's approval through the client's form"] });
        const m = writeDoc(c, "intake", "manifest", { app, root, outputs: PHASES.map((p) => ({ phase: p.id, folder: `${appRel(app)}/${p.dir}`, gate: p.gate ?? null })) });
        files.push(s.json, s.md, m.json, m.md, ...recordGate(c, 0, "APPROVED", answer.approver.trim(), null));
        return done({ ok: true, app, message: `Gate 0 approved by ${answer.approver}. Run opened in ${realMode} mode.`, files: [`${appRel(app)}/run.json`, `${appRel(app)}/ledger.jsonl`, ...files], next: "qe_discover" });
    }));
    server.registerTool("qe_discover", {
        title: "Discover the repository",
        description: "Reads the repository by code: languages, frameworks, manifests, test runners, and every existing test file with its level, test and assertion counts (the brownfield regression baseline). Optional `findings` add the model's architecture notes. Same as /qe-discover.",
        inputSchema: z.object({
            app: appArg, root: rootArg,
            findings: z.object({
                architecture: z.string().optional().describe("monolith, microservices, SPA, API, CLI, library ..."),
                entrypoints: z.array(z.string()).optional(), interfaces: z.array(z.string()).optional().describe("public APIs, routes, commands"),
                notes: z.array(z.string()).optional()
            }).optional().describe("What the client's model found reading the code (prompt agent-repo-intelligence-analyst)")
        }),
        outputSchema: ToolOut,
        annotations: WRITE
    }, guarded("qe_discover", async ({ app, root: r, findings }) => {
        const root = resolveRoot(r);
        checkApp(app);
        const run = requireRun(root, app);
        if (gateStatus(root, app)[0].state !== "APPROVED")
            fail("Gate 0 is not approved");
        const scan = scanRepository(root), inv = scanTests(root);
        const byFramework = {}, byLevel = {};
        for (const f of inv.files) {
            byFramework[f.framework] = (byFramework[f.framework] ?? 0) + 1;
            byLevel[f.level] = (byLevel[f.level] ?? 0) + Math.max(1, f.tests);
        }
        const body = {
            mode: run.mode, scan, runners: detectRunners(root), findings: findings ?? null,
            testInventory: { files: inv.files.length, tests: inv.files.reduce((a, f) => a + f.tests, 0), assertions: inv.files.reduce((a, f) => a + f.assertions, 0), byFramework, byLevel, truncated: inv.truncated },
            regressionBaseline: run.mode === "brownfield" ? inv.files.reduce((a, f) => a + f.tests, 0) : null,
            testFiles: inv.files.map((f) => ({ path: f.path, framework: f.framework, level: f.level, tests: f.tests, assertions: f.assertions, markers: f.markers.join(" ") }))
        };
        const p = writeDoc(ctxOf(root, app), "discovery", "architecture", body);
        return done({ ok: true, app, message: `Discovery: ${scan.languages.join(", ") || "no languages"}; ${inv.files.length} test files with ${body.testInventory.tests} tests.`, files: [p.json, p.md], next: run.mode === "greenfield" ? "prompt qe-stories, then qe_stories_save" : "prompt qe-requirements, then qe_requirements_save", data: { languages: scan.languages, runners: body.runners, testFiles: inv.files.length } });
    }));
    server.registerTool("qe_gate_check", {
        title: "Check what a gate still needs",
        description: "Builds the coverage map (requirement -> scenario -> case -> test -> result) from the saved documents and lists every gap that blocks gate N. Writes qe-output/<app>/coverage-map.json and .md. Same as check-gate.ts.",
        inputSchema: z.object({ app: appArg, root: rootArg, gate: z.number().int().min(1).max(5) }),
        outputSchema: ToolOut,
        annotations: WRITE
    }, guarded("qe_gate_check", async ({ app, root: r, gate }) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireRun(root, app);
        const { checks, paths } = writeCoverage(ctxOf(root, app));
        const c = checks[gate - 1];
        return done({ ok: c.ok, app, message: c.ok ? `Gate ${gate} check passes: the person may approve it.` : `Gate ${gate} check fails: do the missing work before asking for approval.`, files: [paths.json, paths.md], gate: gateOut(c), next: c.ok ? `qe_gate_approve gate ${gate}` : "fix the gaps listed" });
    }));
    server.registerTool("qe_gate_approve", {
        title: "Ask the person to approve a gate (1-4)",
        description: "Runs the gate's coverage check, then asks the person (not the model) through a form to approve or reject. Refuses while the check fails, unless `withGaps` gives the reason the person accepts the gaps. Gate 0 is approved by qe_start, gate 5 by qe_sign.",
        inputSchema: z.object({ app: appArg, root: rootArg, gate: z.number().int().min(1).max(4), withGaps: z.string().optional().describe("Reason to approve despite open gaps (at least 10 characters); recorded and shown in the release report") }),
        outputSchema: ToolOut,
        annotations: WRITE_ONCE
    }, guarded("qe_gate_approve", async ({ app, root: r, gate, withGaps }, ctx) => {
        const root = resolveRoot(r);
        checkApp(app);
        requireRun(root, app);
        const st = gateStatus(root, app);
        if (st[gate - 1].state !== "APPROVED")
            fail(`Gate ${gate - 1} (${GATE_NAMES[gate - 1]}) must be approved first; it is ${st[gate - 1].state}`);
        const { checks } = writeCoverage(ctxOf(root, app));
        const c = checks[gate - 1];
        if (!c.ok && (!withGaps || withGaps.trim().length < 10))
            return done({ ok: false, app, message: `Gate ${gate} cannot be approved yet:\n${gateCheckText(c)}`, files: [], gate: gateOut(c), next: "fix the gaps, or pass withGaps with the person's reason" });
        const msg = `${gateCheckText(c)}${c.ok ? "" : `\nApprove WITH GAPS, reason: ${withGaps}`}\n\nApprove Gate ${gate} (${GATE_NAMES[gate]}) for ${app}?`;
        const { answer, pending } = ask(ctx, `gate${gate}`, msg, GateForm);
        if (pending)
            return pending;
        if (answer.approver.trim().length < 2)
            fail("the approver name is required");
        const decision = answer.decision === "approve" ? "APPROVED" : "REJECTED";
        const files = recordGate(ctxOf(root, app), gate, decision, answer.approver.trim(), c, c.ok ? undefined : withGaps);
        return done({ ok: decision === "APPROVED", app, message: `Gate ${gate} ${decision} by ${answer.approver}.`, files, gate: gateOut(c), next: nextStep(root, app) });
    }));
    server.registerTool("qe_status", {
        title: "Run status",
        description: "Gates and their state (PENDING, APPROVED, REJECTED, CHANGED after approval), ledger integrity, documents per phase, coverage counts and the next step. Writes qe-output/<app>/status.json and .md. Replaces the plugin's panel and dashboard.",
        inputSchema: z.object({ app: appArg, root: rootArg }),
        outputSchema: ToolOut,
        annotations: WRITE
    }, guarded("qe_status", async ({ app, root: r }) => {
        const root = resolveRoot(r);
        checkApp(app);
        const run = requireRun(root, app);
        const gates = gateStatus(root, app), ledger = verifyLedger(root, app);
        const { checks } = writeCoverage(ctxOf(root, app));
        const docs = PHASES.map((p) => ({ phase: p.id, folder: p.dir, documents: (existsSync(join(root, appRel(app), p.dir)) ? readdirSync(join(root, appRel(app), p.dir)).sort() : []).filter((f) => f.endsWith(".json")).join(", ") || "-" }));
        const body = { run, ledger, gates: Object.entries(gates).map(([g, s]) => ({ gate: Number(g), name: GATE_NAMES[Number(g)], ...s })), checks: checks.map((c) => ({ gate: c.gate, ok: c.ok, gaps: c.gaps.length })), counts: checks[4].counts, documents: docs, next: nextStep(root, app) };
        const p = writeDoc(ctxOf(root, app), "app", "status", body);
        return done({ ok: ledger.ok, app, message: `${app}: ${body.gates.map((g) => `G${g.gate} ${g.state}`).join(" · ")} · ledger ${ledger.ok ? `intact (${ledger.entries} entries)` : `BROKEN at line ${ledger.brokenAt}: ${ledger.reason}`}`, files: [p.json, p.md], next: body.next, data: { gates: body.gates, counts: body.counts } });
    }));
    server.registerTool("qe_doctor", {
        title: "Check the environment",
        description: "Read-only: Node version, server version, root folder, git, detected test runners, and whether a run exists. Same as /qe-doctor.",
        inputSchema: z.object({ root: rootArg, app: appArg.optional() }),
        outputSchema: ToolOut,
        annotations: RO
    }, guarded("qe_doctor", async ({ root: r, app }) => {
        const root = resolveRoot(r);
        const git = (() => { try {
            return execFileSync("git", ["--version"], { encoding: "utf-8" }).trim();
        }
        catch {
            return null;
        } })();
        const major = Number(process.versions.node.split(".")[0]);
        const checks = [
            { check: "Node.js >= 22", ok: major >= 22, detail: process.versions.node },
            { check: "server", ok: true, detail: `agentic-qe-mcp ${VERSION}` },
            { check: "root", ok: true, detail: root },
            { check: "git", ok: !!git, detail: git ?? "not found (source_commit will read none)" },
            { check: "test runners", ok: true, detail: detectRunners(root).join(", ") || "none detected" },
            ...(app ? [{ check: `run ${app}`, ok: !!readRun(root, app), detail: readRun(root, app) ? `${OUT}/${app}` : "not started" }] : [])
        ];
        return done({ ok: checks.every((c) => c.ok), app: app ?? "", message: checks.map((c) => `${c.ok ? "ok  " : "FAIL"} ${c.check}: ${c.detail}`).join("\n"), files: [], data: { checks } });
    }));
}
