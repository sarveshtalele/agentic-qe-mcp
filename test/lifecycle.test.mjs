// Created 2026-12-03 22:12 IST by agentic-qe-mcp 0.1.0.
// End-to-end over stdio, the way Claude Code talks to the server: a real client with an elicitation handler (the
// person's answers), a throwaway repository, and the whole lifecycle from Gate 0 to the release sign-off.
// Each test names the SPEC requirement it proves (specs/SPEC.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { route } from "./route.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "build", "index.js");
const root = mkdtempSync(join(tmpdir(), "aqe-mcp-"));
const APP = "calc";

// the repository under test
mkdirSync(join(root, "src"));
writeFileSync(join(root, "src", "calc.js"), [
  "// Calculator used by the checkout service.",
  "export function add(a, b) { return a + b; }",
  "export function divide(a, b) {",
  "  if (b === 0) throw new RangeError(\"division by zero\");",
  "  return a / b;",
  "}",
  ""
].join("\n"));
writeFileSync(join(root, "package.json"), JSON.stringify({ name: "calc", type: "module", scripts: { test: "node --test" } }, null, 2));

/** The person: each elicitation takes the next answer; `asked` keeps what they were shown. */
const answers = [], asked = [];
let client;

before(async () => {
  client = new Client({ name: "aqe-test", version: "0" }, { capabilities: { elicitation: { form: {} } } });
  client.setRequestHandler("elicitation/create", async (req) => {
    asked.push(req.params.message);
    const a = answers.shift();
    if (!a) return { action: "cancel" };
    return a.action ? a : { action: "accept", content: a };
  });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env, QE_ROOT: root }, stderr: "ignore" }));
});
after(async () => { await client?.close(); rmSync(root, { recursive: true, force: true }); });

const call = async (name, args) => {
  const r = await client.callTool(route(name, { app: APP, ...args }));
  const text = r.content?.map((c) => c.text).join("\n") ?? "";
  return { ...r, text, out: r.structuredContent ?? { ok: false, message: text } };
};
const approve = { decision: "approve", approver: "Test Lead" };
const out = (rel) => join(root, "qe-output", APP, rel);

test("SPEC-001/050/053: tools, prompts and resource templates are listed", async () => {
  const tools = (await client.listTools()).tools.map((t) => t.name);
  assert.deepEqual(tools.sort(), ["qe_dashboard", "qe_doctor", "skill_list", "skill_run", "workflow_list", "workflow_next", "workflow_status", "workflow_submit"]);
  const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
  assert.equal(prompts.length, 24);
  assert.ok(prompts.includes("qe-plan") && prompts.includes("agent-confidence-reviewer"));
  const p = await client.getPrompt({ name: "qe-plan", arguments: { app: APP } });
  assert.match(p.messages[0].content.text, /qe_plan_save/);
  const templates = (await client.listResourceTemplates()).resourceTemplates.map((t) => t.uriTemplate);
  assert.ok(templates.includes("qe://{app}/coverage-map"));
});

test("SPEC-025: a phase tool refuses before Gate 0", async () => {
  const r = await call("qe_discover", {});
  assert.equal(r.isError, true);
  assert.match(r.text, /no run for calc/);
});

test("SPEC-022: declining the Gate 0 form creates nothing", async () => {
  answers.push({ action: "decline" });
  const r = await call("qe_start", {});
  assert.equal(r.isError, true);
  assert.ok(!existsSync(join(root, "qe-output")));
});

test("SPEC-010/012/021: Gate 0 approval opens the run; every document has JSON and Markdown", async () => {
  answers.push(approve);
  const r = await call("qe_start", {});
  assert.equal(r.out.ok, true, r.text);
  assert.match(asked.at(-1), /Gate 0 \(Intake\) for calc/);
  for (const f of r.out.files.filter((f) => f.endsWith(".json") && !f.endsWith("run.json"))) assert.ok(r.out.files.includes(f.replace(/\.json$/, ".md")), `${f} has a Markdown twin`);
  const scope = JSON.parse(readFileSync(out("00-intake/scope.json"), "utf-8"));
  assert.equal(scope._meta.app, APP);
  assert.ok(readFileSync(out("00-intake/scope.md"), "utf-8").startsWith("<!--"));
  assert.ok(scope.frameworks.includes("node-test"));
});

test("discovery reads the repository by code", async () => {
  const r = await call("qe_discover", { findings: { architecture: "library", entrypoints: ["src/calc.js"] } });
  assert.equal(r.out.ok, true, r.text);
  assert.ok(existsSync(out("01-discovery/architecture.json")) && existsSync(out("01-discovery/architecture.md")));
});

const reqs = [
  { id: "REQ-CALC-01", title: "Add numbers", text: "add returns the sum of two numbers", priority: "P1", area: "CALC", evidence: { file: "src/calc.js", line: 2, quote: "return a + b" } },
  { id: "REQ-CALC-02", title: "Divide by zero", text: "divide throws RangeError when the divisor is zero", priority: "P0", area: "CALC", evidence: { file: "src/calc.js", line: 4, quote: "division by zero" } }
];

test("SPEC-040: requirement evidence is checked against the repository", async () => {
  const bad = await call("qe_requirements_save", { requirements: [{ ...reqs[0], evidence: { file: "src/calc.js", line: 2, quote: "return a * b" } }] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /quote is not in src\/calc.js/);
  const fileOnly = await call("qe_requirements_save", { requirements: [{ ...reqs[0], evidence: { file: "src/calc.js" } }] });
  assert.equal(fileOnly.isError, true);
  assert.match(fileOnly.text, /needs file, line and quote/);
  const r = await call("qe_requirements_save", { requirements: reqs });
  assert.equal(r.out.ok, true, r.text);
});

test("SPEC-022/023: Gate 1 is approved by the person's form and chained in the ledger", async () => {
  answers.push(approve);
  const r = await call("qe_gate_approve", { gate: 1 });
  assert.equal(r.out.ok, true, r.text);
  const ledger = readFileSync(out("ledger.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  const i = ledger.findLastIndex((e) => e.gate === 1);
  assert.ok(i > 0, "a Gate 1 entry");
  assert.equal(ledger[i].prev_hash, ledger[i - 1].hash);
  assert.ok(ledger.slice(i + 1).every((e) => e.event === "hook"), "only hook entries (hooks/ledger.mjs) follow it");
});

test("SPEC-024: editing approved documents reopens the gate", async () => {
  const r = await call("qe_requirements_save", { requirements: reqs.map((q) => ({ ...q, title: q.title + "." })) });
  assert.match(r.text, /now CHANGED/);
  const plan = await call("qe_plan_save", { strategy: { objectives: ["x"] }, scenarios: [] });
  assert.equal(plan.isError, true);
  answers.push(approve);
  assert.equal((await call("qe_gate_approve", { gate: 1 })).out.ok, true);
});

test("SPEC-031: Gate 2 refuses a plan without a reason for missing levels, then passes", async () => {
  const scenarios = [
    { id: "SC-CALC-001", area: "CALC", title: "add sums", level: "Unit", priority: "P1", requirementIds: ["REQ-CALC-01"] },
    { id: "SC-CALC-002", area: "CALC", title: "divide by zero throws", level: "Unit", priority: "P0", requirementIds: ["REQ-CALC-02"] }
  ];
  await call("qe_plan_save", { strategy: { objectives: ["Prove arithmetic"] }, scenarios });
  const blocked = await call("qe_gate_approve", { gate: 2 });
  assert.equal(blocked.out.ok, false);
  assert.match(blocked.text, /no Integration scenarios/);
  await call("qe_plan_save", { strategy: { objectives: ["Prove arithmetic"] }, scenarios, skippedLevels: [{ level: "Integration", reason: "a pure library with no collaborators" }, { level: "E2E", reason: "no user interface or service to drive" }] });
  answers.push(approve);
  assert.equal((await call("qe_gate_approve", { gate: 2 })).out.ok, true);
});

const cases = [
  { id: "TC-CALC-001", title: "add 2 and 3", planScenarioIds: ["SC-CALC-001"], level: "Unit", type: "Positive", priority: "P1", component: { file: "src/calc.js", line: 2, symbol: "add" }, steps: ["call add(2, 3)"], expected: "5", oracle: "specified" },
  { id: "TC-CALC-002", title: "divide by zero", planScenarioIds: ["SC-CALC-002"], level: "Unit", type: "Exception", priority: "P0", component: { file: "src/calc.js", line: 4, symbol: "divide" }, steps: ["call divide(1, 0)"], expected: "RangeError", oracle: "specified" }
];
const full = (kind) => kind === "design" ? { source_proven: 30, correct_target: 25, expected_derivable: 25, fixture_validity: 20 } : { compilable: 30, assertion_integrity: 30, import_safety: 20, traceability_present: 20 };

test("SPEC-032/043: design reviews follow the rubric and Gate 3 needs them", async () => {
  const d = await call("qe_design_save", { cases });
  assert.equal(d.out.ok, true, d.text);
  const noReview = await call("qe_gate_approve", { gate: 3 });
  assert.match(noReview.text, /no design confidence review/);
  const wrong = await call("qe_review_save", { kind: "design", reviewer: "confidence-reviewer", items: [{ id: "TC-CALC-001", confidence: { scores: full("design"), total: 90, verdict: "APPROVED", component: cases[0].component } }] });
  assert.equal(wrong.isError, true);
  assert.match(wrong.text, /total 90 does not equal/);
  const items = cases.map((c) => ({ id: c.id, confidence: { scores: full("design"), total: 100, verdict: "APPROVED", component: c.component }, audit: { verdict: "COVERS", reason: "asserts the scenario's expected result" } }));
  assert.equal((await call("qe_review_save", { kind: "design", reviewer: "confidence-reviewer", items })).out.ok, true);
  answers.push(approve);
  assert.equal((await call("qe_gate_approve", { gate: 3 })).out.ok, true);
});

const testFile = {
  path: "test/calc.test.js", caseIds: ["TC-CALC-001", "TC-CALC-002"], framework: "node:test",
  content: [
    "// CASE_ID: TC-CALC-001, TC-CALC-002",
    "import { test } from \"node:test\";",
    "import assert from \"node:assert/strict\";",
    "import { add, divide } from \"../src/calc.js\";",
    "test(\"tc_calc_001_add_sums\", () => { assert.equal(add(2, 3), 5); });",
    "test(\"tc_calc_002_divide_by_zero_throws\", () => { assert.throws(() => divide(1, 0), RangeError); });"
  ].join("\n")
};

test("SPEC-042: tests are checked, written only with consent, and never overwrite foreign tests", async () => {
  const bad = await call("qe_tests_save", { files: [{ ...testFile, content: testFile.content.replace("// CASE_ID: TC-CALC-001, TC-CALC-002\n", "") }] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /CASE_ID/);
  answers.push({ consent: false });
  assert.equal((await call("qe_tests_save", { files: [testFile] })).out.ok, false);
  assert.ok(!existsSync(join(root, testFile.path)));
  answers.push({ consent: true });
  const r = await call("qe_tests_save", { files: [testFile] });
  assert.equal(r.out.ok, true, r.text);
  assert.ok(existsSync(join(root, testFile.path)));
  const items = cases.map((c) => ({ id: c.id, confidence: { scores: full("code"), total: 100, verdict: "APPROVED", file: testFile.path }, audit: { verdict: "COVERS", reason: "the test calls the component and asserts the result" } }));
  assert.equal((await call("qe_review_save", { kind: "code", reviewer: "confidence-reviewer", items })).out.ok, true);
  answers.push(approve);
  const g4 = await call("qe_gate_approve", { gate: 4 });
  assert.equal(g4.out.ok, true, g4.text);
});

test("SPEC-044/034: execution runs with consent and maps results to cases", async () => {
  answers.push({ consent: true });
  const r = await call("qe_tests_execute", { runner: "node-test" });
  assert.match(asked.at(-1), /--test-reporter=junit/);
  assert.equal(r.out.ok, true, r.text);
  assert.equal(r.out.data.passed, 2);
  assert.equal(r.out.data.notRun, 0);
});

test("traceability and the release sign-off (Gate 5) with an integrity block", async () => {
  assert.equal((await call("qe_trace", {})).out.ok, true);
  answers.push({ decision: "approve", approver: "Release Owner" });
  const r = await call("qe_sign", {});
  assert.equal(r.out.ok, true, r.text);
  const so = JSON.parse(readFileSync(out("09-release/signoff.json"), "utf-8"));
  assert.ok(so.integrity.some((i) => i.path === testFile.path));
  assert.ok(so.integrity.some((i) => i.path === `qe-output/${APP}/ledger.jsonl`), "the ledger is in the integrity block");
  const st = await call("qe_status", {});
  assert.match(st.text, /G5 APPROVED/);
  assert.match(st.text, /ledger intact/);
  const res = await client.readResource({ uri: `qe://${APP}/coverage-map` });
  assert.equal(JSON.parse(res.contents[0].text).checks[4].ok, true);
});

test("SPEC-024: editing a generated test after Gate 4 reopens Gate 4", async () => {
  appendFileSync(join(root, testFile.path), "\n// edited after approval\n");
  assert.match((await call("qe_status", {})).text, /G4 CHANGED/);
});

test("SPEC-032: a code review of a test that changed since does not count", async () => {
  assert.match((await call("qe_gate_check", { gate: 4 })).text, /tests changed after their code review/);
});

test("the dashboard model has the execution run and a finished workflow", async () => {
  const { stateOf } = await import("../build/dashboard.js");
  const s = stateOf(root, APP);
  assert.ok(s.executions.length >= 1, "Results has the run from summary.json");
  assert.equal(s.executions[0].passed, 2);
  assert.ok(Array.isArray(s.workflow.settled));
});

test("SPEC-026/063: every call on the run is in its progress log, in the project-scope folder", async () => {
  const { readdirSync } = await import("node:fs");
  const dir = join(root, ".agentic-qe-mcp", "runs");
  const files = readdirSync(dir);
  assert.equal(files.length, 1);
  assert.match(files[0], /^calc-\d{8}T\d{6}-[0-9a-f]{6}\.progress\.jsonl$/);
  const log = readFileSync(join(dir, files[0]), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(log.some((e) => e.tool === "qe_gate_approve" && e.outcome === "waiting-for-person"));
  assert.ok(log.some((e) => e.tool === "qe_sign" && e.outcome === "ok"));
  assert.ok(log.some((e) => e.outcome === "refused"));
  assert.deepEqual(log.map((e) => e.seq), log.map((_, i) => i + 1));
});

test("SPEC-023: a tampered ledger is reported", async () => {
  const f = out("ledger.jsonl");
  const lines = readFileSync(f, "utf-8").trim().split("\n");
  const e = JSON.parse(lines[1]); e.approver = "someone else"; lines[1] = JSON.stringify(e);
  writeFileSync(f, lines.join("\n") + "\n");
  const st = await call("qe_status", {});
  assert.equal(st.out.ok, false);
  assert.match(st.text, /BROKEN at line 2/);
  appendFileSync(f, "");
});
