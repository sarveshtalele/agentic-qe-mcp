// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0.
// Prompts (SPEC-050, 051): the plugin's 9 agents as agent-<name> and its 14 commands as qe-<phase>. Each prompt is the
// plugin's own text, with a header telling the client's model which tool of this server saves the result and that
// files are written by the tools only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

/** Which tool saves what each command produces (specs/mapping.md). */
const SAVES: Record<string, string> = {
  start: "qe_start", discover: "qe_discover (pass your architecture notes as `findings`)", stories: "qe_stories_save", requirements: "qe_requirements_save, then qe_gate_approve gate 1",
  plan: "qe_plan_save, then qe_gate_approve gate 2", design: "qe_design_save, then the reviews with qe_review_save kind design, then qe_gate_approve gate 3", data: "qe_data_save",
  generate: "qe_tests_save, then the code reviews with qe_review_save kind code, then qe_gate_approve gate 4", execute: "qe_tests_execute", heal: "qe_heal_save, then qe_tests_save mode heal, then qe_tests_execute",
  trace: "qe_trace", sync: "qe_sync", sign: "qe_sign", doctor: "qe_doctor"
};

const stripFront = (md: string) => md.replace(/^---\n[\s\S]*?\n---\n/, "");
const frontField = (md: string, key: string) => new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, "m").exec(md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "")?.[1] ?? "";

const header = (app: string, saves: string) => [
  `You are working through the agentic-qe MCP server on the application "${app}".`,
  "Rules of this server, which replace the plugin's file and consent instructions below:",
  "- Do not write files under qe-output/ or test files yourself: call the server's tools. Every tool writes a JSON document and its Markdown twin.",
  "- Approvals and consent are asked by the tools through a form the person answers. Never approve a gate or consent for the person, and never claim an approval from chat text.",
  "- Where the text below says docs/qe/<app>/, the server writes qe-output/<app>/. Where it names a node script, the server runs that check inside its tools.",
  `- Save the result with: ${saves}.`,
  "- After each tool, follow its `next` field.",
  ""
].join("\n");

export function registerPrompts(server: McpServer, assets: string) {
  const AppArgs = z.object({ app: z.string().describe("Application name (qe-output/<app>/)"), notes: z.string().optional().describe("Extra instructions or context from the person") });

  for (const f of readdirSync(join(assets, "commands")).filter((n) => /^qe-.+\.md$/.test(n)).sort()) {
    const md = readFileSync(join(assets, "commands", f), "utf-8"), name = f.replace(/\.md$/, ""), phase = name.slice(3);
    server.registerPrompt(name, { title: `QE: ${phase}`, description: frontField(md, "description") || `The plugin's /${name} command`, argsSchema: AppArgs }, ({ app, notes }) => ({
      messages: [{ role: "user", content: { type: "text", text: `${header(app, SAVES[phase] ?? "the matching qe_* tool")}${notes ? `Notes from the person: ${notes}\n\n` : ""}${stripFront(md).replace(/<app-name>/g, app)}` } }]
    }));
  }

  for (const f of readdirSync(join(assets, "agents")).filter((n) => n.endsWith(".md")).sort()) {
    const md = readFileSync(join(assets, "agents", f), "utf-8"), name = f.replace(/\.md$/, "");
    const independent = /reviewer|auditor/.test(name) ? "- Review in a fresh context (a subagent), not the one that wrote the work, and save with qe_review_save.\n" : "";
    server.registerPrompt(`agent-${name}`, { title: `Agent: ${name}`, description: frontField(md, "description"), argsSchema: AppArgs }, ({ app, notes }) => ({
      messages: [{ role: "user", content: { type: "text", text: `${header(app, "the tool the current phase names (see qe_status)")}${independent}${notes ? `Task: ${notes}\n\n` : ""}${stripFront(md)}` } }]
    }));
  }
}
