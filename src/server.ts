// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0. Skills, hooks and workflows: 0.3.0.
// One McpServer per connection (serveStdio calls the factory for each era it negotiates). The server is an engine:
// skills (skills/), agents (agents/), hooks (hooks/) and workflows (workflows/) are data it loads; the tools run them.
// Tools: skill_list, skill_run, workflow_list, workflow_status, workflow_next, workflow_submit, qe_doctor, qe_dashboard.
// Also: a qe-<phase> prompt per command skill, an agent-<name> prompt per agent, the coverage-map resources, and every
// skill folder through the MCP skills extension (SEP-2640).
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import { loadSkills as serveSkills } from "@modelcontextprotocol/server/ext/skills/node";
import * as z from "zod/v4";
import { VERSION } from "./engine/workspace.ts";
import { actions } from "./engine/actions.ts";
import { PACKAGE_DIR } from "./engine/skills.ts";
import { loadWorkflows } from "./engine/workflow.ts";
import { loadHooks } from "./engine/hooks.ts";
import { registerWorkflowTools } from "./tools/workflow.ts";
import { registerPrompts } from "./prompts.ts";
import { registerResources } from "./resources.ts";
import { registerDashboard } from "./dashboard.ts";
import { ToolOut } from "./tools/common.ts";

const INSTRUCTIONS = `agentic-qe: a gated QE lifecycle for one repository (the root: QE_ROOT, CLAUDE_PROJECT_DIR or the working directory), run as a workflow of skills.
Workflow: call workflow_next {app}. The server picks the step: gates and auto steps run at once; for a step you must write, it returns the instructions and input schema, and you send the result with workflow_submit {app, step, input}. Repeat until the workflow is complete. workflow_status shows every step.
Single skills: skill_list, then skill_run {skill} for its instructions, {skill, app, input} to run its action, or {skill, script, args} to have the server run one of its scripts.
You write the content; the server checks it by code and saves JSON plus Markdown under qe-output/<app>/. Gates and consent are answered by the person through forms; never answer them yourself.`;

let served: Awaited<ReturnType<typeof serveSkills>> | undefined;

export async function createServer(): Promise<McpServer> {
  // fail at start-up, not mid-run, when a skill, workflow or hook file is broken
  loadWorkflows();
  await loadHooks();
  const server = new McpServer({ name: "agentic-qe-mcp", version: VERSION }, { instructions: INSTRUCTIONS });
  registerWorkflowTools(server);
  const doctor = actions.get("qe_doctor")!;
  server.registerTool("qe_doctor", { title: doctor.title, description: doctor.description, inputSchema: doctor.input as z.ZodObject<any>, outputSchema: ToolOut, annotations: doctor.annotations }, doctor.run);
  registerPrompts(server);
  registerResources(server);
  registerDashboard(server);
  served ??= await serveSkills(join(PACKAGE_DIR, "skills"));
  served.attach(server);
  return server;
}
