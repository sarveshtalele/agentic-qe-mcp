// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Skills, hooks and workflows as data (SPEC-070..074): a skill, a hook and a workflow added from outside the package
// (AGENTIC_QE_MCP_EXTRA_DIR) are loaded without code changes; workflow order is enforced by the server; scripts that
// may write ask the person first; a before-hook can deny.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "build", "index.js");
const root = mkdtempSync(join(tmpdir(), "aqe-engine-root-"));
const extra = mkdtempSync(join(tmpdir(), "aqe-engine-extra-"));
const put = (rel, body) => { mkdirSync(dirname(join(extra, rel)), { recursive: true }); writeFileSync(join(extra, rel), body); };

put("skills/hello-skill/SKILL.md", "---\nname: hello-skill\ndescription: A fixture skill added from outside the package.\n---\n# Hello\nSay hello.\n");
put("skills/hello-skill/skill.json", JSON.stringify({ actions: ["qe_status"], readOnlyScripts: ["hello"] }));
put("skills/hello-skill/scripts/hello.mjs", "console.log(JSON.stringify({ hello: process.argv.slice(2), root: process.env.QE_ROOT }));\n");
put("skills/hello-skill/scripts/writer.mjs", "import { writeFileSync } from 'node:fs'; writeFileSync('written.txt', 'x'); console.log('{}');\n");
put("hooks/hooks.json", JSON.stringify({ hooks: { "script.before": [{ module: "./deny-bad.mjs" }] } }));
put("hooks/deny-bad.mjs", "export default (e) => (e.args?.includes('bad') ? { deny: 'the argument bad is not allowed' } : undefined);\n");
put("workflows/hello.json", JSON.stringify({ name: "hello", description: "Fixture workflow", steps: [
  { id: "start", skill: "qe-start", action: "qe_start", done: { gate: 0 } },
  { id: "greet", skill: "hello-skill", script: "hello", scriptArgs: ["{app}"], done: { doc: "discovery.architecture" } }
] }));

const answers = [], asked = [];
let client;
before(async () => {
  client = new Client({ name: "aqe-engine", version: "0" }, { capabilities: { elicitation: { form: {} } } });
  client.setRequestHandler("elicitation/create", async (req) => { asked.push(req.params.message); const a = answers.shift(); return a ? { action: "accept", content: a } : { action: "cancel" }; });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env, QE_ROOT: root, AGENTIC_QE_MCP_EXTRA_DIR: extra }, stderr: "ignore" }));
});
after(async () => { await client?.close(); rmSync(root, { recursive: true, force: true }); rmSync(extra, { recursive: true, force: true }); });

const call = async (name, args) => {
  const r = await client.callTool({ name, arguments: args });
  return { ...r, text: r.content?.map((c) => c.text).join("\n") ?? "" };
};

test("SPEC-070: a skill and a workflow added in the extra folder are listed with the package's", async () => {
  const skills = await call("skill_list", {});
  assert.match(skills.text, /hello-skill/);
  assert.match(skills.text, /qe-plan/);
  const wfs = await call("workflow_list", {});
  assert.match(wfs.text, /hello: Fixture workflow/);
  assert.match(wfs.text, /qe-lifecycle/);
});

test("SPEC-071: a read-only skill script runs without a form, inside the repository", async () => {
  const r = await call("skill_run", { skill: "hello-skill", script: "hello", args: ["a", "b"] });
  assert.notEqual(r.isError, true, r.text);
  assert.deepEqual(r.structuredContent.json.hello, ["a", "b"]);
  assert.equal(asked.length, 0);
});

test("SPEC-071: a script that may write asks the person; declining runs nothing", async () => {
  const r = await call("skill_run", { skill: "hello-skill", script: "writer" });
  assert.equal(r.isError, true);
  assert.match(asked.at(-1), /writer/);
  assert.equal(existsSync(join(root, "written.txt")), false);
  answers.push({ consent: true });
  const ok = await call("skill_run", { skill: "hello-skill", script: "writer" });
  assert.notEqual(ok.isError, true, ok.text);
  assert.equal(existsSync(join(root, "written.txt")), true);
});

test("SPEC-071: script paths outside the repository are refused", async () => {
  const r = await call("skill_run", { skill: "hello-skill", script: "hello", args: ["../outside"] });
  assert.equal(r.isError, true);
});

test("SPEC-072: a script.before hook from the extra folder denies the call", async () => {
  const r = await call("skill_run", { skill: "hello-skill", script: "hello", args: ["bad"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /hook: .\/deny-bad.mjs: the argument bad is not allowed/);
});

test("SPEC-073: the server enforces workflow order", async () => {
  const early = await call("workflow_submit", { app: "demo", workflow: "qe-lifecycle", step: "plan", input: {} });
  assert.equal(early.isError, true);
  assert.match(early.text, /not the current step; the current step is "start"/);
  const next = await call("workflow_next", { app: "demo" });
  assert.equal(next.structuredContent.current, "start");
  assert.match(next.text, /workflow_submit/);
});

test("SPEC-073: submitting the current step runs its action and names the next step", async () => {
  answers.push({ decision: "approve", approver: "Engine Tester" });
  const r = await call("workflow_submit", { app: "demo", workflow: "hello", step: "start", input: { mode: "brownfield", scope: "unit" } });
  assert.notEqual(r.isError, true, r.text);
  assert.match(r.text, /next step "greet"/);
  assert.match(r.text, /^Workflow: next step "greet"/m);
  assert.doesNotMatch(r.text, /^Next:/m, "one next hint, from the workflow");
  const s = await call("workflow_next", { app: "demo", workflow: "hello" });
  assert.notEqual(s.isError, true, s.text);
  assert.deepEqual(s.structuredContent.json.hello, ["demo"]);
});

test("SPEC-074: a skill's action runs through skill_run", async () => {
  const r = await call("skill_run", { skill: "hello-skill", app: "demo", input: {} });
  assert.notEqual(r.isError, true, r.text);
  assert.match(r.text, /G0 APPROVED/);
});

test("docs/extending.md: the example extra folder loads and its scripts run", async () => {
  const { loadSkills, runScript, PACKAGE_DIR } = await import("../build/engine/skills.js");
  const { loadWorkflows } = await import("../build/engine/workflow.js");
  const ex = join(dirname(fileURLToPath(import.meta.url)), "..", "examples", "extra");
  const skills = loadSkills([PACKAGE_DIR, ex]);
  const s = skills.get("todo-scan");
  assert.equal(s?.source, "extra");
  assert.deepEqual(s.readOnlyScripts, ["scan"]);
  assert.ok(loadWorkflows([PACKAGE_DIR, ex], skills).has("todo-check"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "a.js"), "// TODO: cover the empty cart\n");
  const r = await runScript(root, s, "scan", ["src"]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.json.count, 1);
});

