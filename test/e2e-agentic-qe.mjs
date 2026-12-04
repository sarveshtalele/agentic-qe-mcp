// Created 2026-12-03 22:14 IST by agentic-qe-mcp 0.1.0.
// Manual end-to-end run on a real repository: a snapshot of the agentic-qe plugin in .e2e/agentic-qe (gitignored).
// The content (requirements, plan, cases, test code, reviews) was written by the Claude Code session that built this
// server, acting as the client AI, after reading hooks/src/confidence.ts. The person's form answers are scripted and
// say so in the approver name. Run: node test/e2e-agentic-qe.mjs [path-to-snapshot]
import { readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { route } from "./route.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] ?? join(here, "..", ".e2e", "agentic-qe"));
const APP = "aqe";
const PERSON = "scripted e2e approver";

const answers = [];
const client = new Client({ name: "aqe-e2e", version: "0" }, { capabilities: { elicitation: { form: {} } } });
client.setRequestHandler("elicitation/create", async (req) => {
  console.log(`\n  [form shown to the person]\n  ${req.params.message.split("\n").join("\n  ")}`);
  const a = answers.shift() ?? { action: "cancel" };
  console.log(`  [answer] ${JSON.stringify(a)}`);
  return a.action ? a : { action: "accept", content: a };
});
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(here, "..", "build", "index.js")], env: { ...process.env, QE_ROOT: root }, stderr: "inherit" }));

async function step(name, args, ...formAnswers) {
  answers.push(...formAnswers);
  const r = await client.callTool(route(name, { app: APP, ...args }));
  const text = r.content.map((c) => c.text).join("\n");
  console.log(`\n=== ${name}${r.isError ? " (refused)" : ""}\n${text}`);
  if (r.isError || r.structuredContent?.ok === false) throw new Error(`${name} did not complete`);
  return r.structuredContent;
}
const approve = { decision: "approve", approver: PERSON };
const SRC = "hooks/src/confidence.ts";

await step("qe_start", { mode: "brownfield", scope: "unit" }, approve);
await step("qe_discover", { findings: { architecture: "Claude Code plugin: TypeScript hooks run by Node, skills, agents and commands as Markdown", entrypoints: ["hooks/src/*.ts", "skills/*/scripts/*.ts"], interfaces: ["hook events (PreToolUse, PostToolUse, UserPromptSubmit)", "slash commands /agentic-qe:qe-*"], notes: ["This run covers the confidence rubric in hooks/src/confidence.ts only"] } });

await step("qe_requirements_save", {
  personas: ["QE lead who approves gates", "Reviewer agent that scores cases"],
  requirements: [
    { id: "REQ-CONF-01", title: "Perfect score is approved", text: "A review total of exactly 100 gets the verdict APPROVED", priority: "P0", area: "CONF", type: "functional", evidence: { file: SRC, line: 36, quote: 'total === 100 ? "APPROVED"' } },
    { id: "REQ-CONF-02", title: "Threshold for revise", text: "A total from 70 (THRESHOLD) to 99 gets REVISE, below 70 gets REJECT", priority: "P0", area: "CONF", type: "functional", evidence: { file: SRC, line: 17, quote: "export const THRESHOLD = 70;" } },
    { id: "REQ-CONF-03", title: "Evidence citations", text: "A citation path:line or path:line-line is read as the file and the first line; any other shape is not a citation", priority: "P1", area: "CONF", type: "functional", evidence: { file: SRC, line: 42, quote: "(?:-\\d+)?$/" } }
  ]
});
await step("qe_gate_approve", { gate: 1 }, approve);

await step("qe_plan_save", {
  strategy: { objectives: ["Prove the verdict rule and the citation reader that every gate relies on"], risks: [{ area: "CONF", risk: "an off-by-one at 70 or 100 lets a weak case pass Gate 3", level: "high" }], outOfScope: ["the rest of the plugin"], exitCriteria: ["every scenario has a passing test"] },
  scenarios: [
    { id: "SC-CONF-001", area: "CONF", title: "100 is APPROVED and 99 is not", level: "Unit", priority: "P0", risk: "high", technique: "boundary", requirementIds: ["REQ-CONF-01"] },
    { id: "SC-CONF-002", area: "CONF", title: "70 is REVISE and 69 is REJECT", level: "Unit", priority: "P0", risk: "high", technique: "boundary", requirementIds: ["REQ-CONF-02"] },
    { id: "SC-CONF-003", area: "CONF", title: "citations with a line, a range, and malformed text", level: "Unit", priority: "P1", risk: "medium", technique: "equivalence", requirementIds: ["REQ-CONF-03"] }
  ],
  skippedLevels: [{ level: "Integration", reason: "pure functions with no collaborators; the hooks that call them have their own suite" }, { level: "E2E", reason: "no user interface; gates are exercised by tests/plugin/coverage-gates.test.ts" }]
});
await step("qe_gate_approve", { gate: 2 }, approve);

const cases = [
  { id: "TC-AQE-001", title: "verdictFor(100) is APPROVED, verdictFor(99) is REVISE", planScenarioIds: ["SC-CONF-001"], level: "Unit", type: "Boundary", priority: "P0", component: { file: SRC, line: 36, symbol: "verdictFor" }, steps: ["call verdictFor(100)", "call verdictFor(99)"], expected: "APPROVED, then REVISE", oracle: "specified" },
  { id: "TC-AQE-002", title: "verdictFor(70) is REVISE, verdictFor(69) is REJECT", planScenarioIds: ["SC-CONF-002"], level: "Unit", type: "Boundary", priority: "P0", component: { file: SRC, line: 36, symbol: "verdictFor" }, steps: ["call verdictFor(70)", "call verdictFor(69)"], expected: "REVISE, then REJECT", oracle: "specified" },
  { id: "TC-AQE-003", title: "parseCite reads path:line and path:line-line", planScenarioIds: ["SC-CONF-003"], level: "Unit", type: "Positive", priority: "P1", component: { file: SRC, line: 41, symbol: "parseCite" }, steps: ["parseCite('src/a.ts:12')", "parseCite('src/a.ts:12-20')"], expected: "{file: 'src/a.ts', line: 12} both times", oracle: "specified" },
  { id: "TC-AQE-004", title: "parseCite refuses text that is not a citation", planScenarioIds: ["SC-CONF-003"], level: "Unit", type: "Negative", priority: "P1", component: { file: SRC, line: 41, symbol: "parseCite" }, steps: ["parseCite('src/a.ts')", "parseCite('src/a.ts:abc')", "parseCite(':12')"], expected: "null each time", oracle: "specified" }
];
await step("qe_design_save", { cases });
const designScores = { source_proven: 30, correct_target: 25, expected_derivable: 25, fixture_validity: 20 };
await step("qe_review_save", { kind: "design", reviewer: "agent-confidence-reviewer and agent-coverage-auditor (client session)", items: cases.map((c) => ({ id: c.id, confidence: { scores: designScores, total: 100, verdict: "APPROVED", component: c.component }, audit: { verdict: "COVERS", reason: `the steps hit the boundary named by ${c.planScenarioIds[0]}`, evidence: `${SRC}:${c.component.line}` } })) });
await step("qe_gate_approve", { gate: 3 }, approve);

const TEST = "tests/plugin/mcp-confidence.test.ts";
const code = readFileSync(join(here, "fixtures", "mcp-confidence.test.ts"), "utf-8");
await step("qe_tests_save", { files: [{ path: TEST, content: code, caseIds: cases.map((c) => c.id), framework: "node:test" }] }, { consent: true });
const codeScores = { compilable: 30, assertion_integrity: 30, import_safety: 20, traceability_present: 20 };
await step("qe_review_save", { kind: "code", reviewer: "agent-confidence-reviewer and agent-coverage-auditor (client session)", items: cases.map((c) => ({ id: c.id, confidence: { scores: codeScores, total: 100, verdict: "APPROVED", file: TEST }, audit: { verdict: "COVERS", reason: "the test calls the symbol with the designed inputs and asserts the expected value" } })) });
await step("qe_gate_approve", { gate: 4 }, approve);

await step("qe_tests_execute", { runner: "node-test" }, { consent: true });
await step("qe_trace", {});
await step("qe_sign", {}, { decision: "approve", approver: PERSON });
await step("qe_status", {});
await client.close();
