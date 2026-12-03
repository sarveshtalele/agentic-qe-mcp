// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0.
// One McpServer per connection (serveStdio calls the factory for each era it negotiates): 19 tools (one is the dashboard), 23 prompts,
// 3 resource templates and the plugin's 11 skills through the skills extension (SEP-2640).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { VERSION } from "./engine/workspace.ts";
import { registerLifecycle } from "./tools/lifecycle.ts";
import { registerAnalysis } from "./tools/analysis.ts";
import { registerBuild } from "./tools/build.ts";
import { registerPrompts } from "./prompts.ts";
import { registerResources } from "./resources.ts";
import { registerDashboard } from "./dashboard.ts";

export const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");

const INSTRUCTIONS = `agentic-qe: a gated QE lifecycle for one repository (the root: QE_ROOT, CLAUDE_PROJECT_DIR or the working directory).
Order: qe_start (Gate 0) -> qe_discover -> [qe_stories_save] -> qe_requirements_save -> Gate 1 -> qe_plan_save -> Gate 2 -> qe_design_save, qe_data_save, qe_review_save (design) -> Gate 3 -> qe_tests_save, qe_review_save (code) -> Gate 4 -> qe_tests_execute, qe_heal_save -> qe_trace -> qe_sign (Gate 5).
You write the content (use the qe-<phase> and agent-<name> prompts); the tools check it by code and save JSON plus Markdown under qe-output/<app>/.
Gates and consent are answered by the person through forms; never answer them yourself. qe_status shows where a run stands and the next step.`;

let skills: Awaited<ReturnType<typeof loadSkills>> | undefined;

export async function createServer(): Promise<McpServer> {
  const server = new McpServer({ name: "agentic-qe-mcp", version: VERSION }, { instructions: INSTRUCTIONS });
  registerLifecycle(server);
  registerAnalysis(server);
  registerBuild(server);
  registerPrompts(server, ASSETS);
  registerResources(server);
  registerDashboard(server);
  skills ??= await loadSkills(join(ASSETS, "skills"));
  skills.attach(server);
  return server;
}
