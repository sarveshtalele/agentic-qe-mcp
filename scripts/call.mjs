// Created 2026-12-03 23:00 IST by agentic-qe-mcp 0.1.0.
// Calls one tool from a shell, for runs driven outside an MCP client. A form the server asks for is answered from
// the answers file (key -> content, or {"action":"decline"}); with no answer the form is printed, cancelled (the tool
// writes nothing) and the exit code is 3, so the person can answer and the call can be repeated.
// Usage: node scripts/call.mjs <root> <tool or action> <args.json> [answers.json]
// An action name (qe_plan_save ...) is sent through skill_run with the skill that lists it (0.3.0).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { route } from "../test/route.mjs";

const [root, tool, argsFile, answersFile] = process.argv.slice(2);
const args = JSON.parse(readFileSync(argsFile, "utf-8"));
const answers = answersFile ? JSON.parse(readFileSync(answersFile, "utf-8")) : [];
let unanswered = null;
const client = new Client({ name: "agentic-qe-mcp-call", version: "0" }, { capabilities: { elicitation: { form: {} } } });
client.setRequestHandler("elicitation/create", async (req) => {
  const a = answers.shift();
  if (a) { console.log(`[form] ${req.params.message}\n[answer] ${JSON.stringify(a)}`); return a.action ? a : { action: "accept", content: a }; }
  unanswered = req.params.message;
  return { action: "cancel" };
});
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), "..", "build", "index.js")], env: { ...process.env, QE_ROOT: root }, stderr: "inherit" }));
const r = await client.callTool(route(tool, args), undefined, { timeout: 960_000 });
await client.close();
if (unanswered) { console.log(`FORM NEEDS AN ANSWER:\n${unanswered}`); process.exit(3); }
console.log(r.content.map((c) => c.text).join("\n"));
process.exit(r.isError || r.structuredContent?.ok === false ? 1 : 0);
