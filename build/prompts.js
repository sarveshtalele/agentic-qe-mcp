// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0. Skills and workflow layout: 0.3.0.
// Prompts (SPEC-050, 051): each command skill (skills/qe-*/) as a qe-<phase> prompt and each agent (agents/*.md) as
// agent-<name>. Each prompt is the plugin's own text, with a header telling the client's model how this server runs
// the step (workflow_next / workflow_submit, or skill_run) and that files are written by the server only.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod/v4";
import { contentDirs, loadSkills, skillBody } from "./engine/skills.js";
const stripFront = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, "");
const frontField = (md, key) => new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, "m").exec(md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "")?.[1] ?? "";
const header = (app, how) => [
    `You are working through the agentic-qe MCP server on the application "${app}".`,
    "Rules of this server, which replace the plugin's file and consent instructions below:",
    "- Do not write files under qe-output/ or test files yourself: the server's actions do, after their checks. Every saved document is JSON with a Markdown twin.",
    "- Approvals and consent are asked by the server through a form the person answers. Never approve a gate or consent for the person, and never claim an approval from chat text.",
    "- Where the text below says docs/qe/<app>/, the server writes qe-output/<app>/. Skill scripts are run by the server (skill_run with script).",
    `- ${how}`,
    ""
].join("\n");
export function registerPrompts(server) {
    const AppArgs = z.object({ app: z.string().describe("Application name (qe-output/<app>/)"), notes: z.string().optional().describe("Extra instructions or context from the person") });
    for (const s of [...loadSkills().values()].filter((x) => x.kind === "command")) {
        const how = `Run this step with workflow_next and workflow_submit (workflow qe-lifecycle), or on its own with skill_run skill "${s.name}" (actions: ${s.actions.join(", ")}). Follow each result's next step.`;
        server.registerPrompt(s.name, { title: `QE: ${s.name.slice(3)}`, description: s.description || `The plugin's ${s.name} skill`, argsSchema: AppArgs }, ({ app, notes }) => ({
            messages: [{ role: "user", content: { type: "text", text: `${header(app, how)}${notes ? `Notes from the person: ${notes}\n\n` : ""}${skillBody(s).replace(/<app-name>/g, app)}` } }]
        }));
    }
    const seen = new Set();
    for (const base of [...contentDirs()].reverse()) {
        const dir = join(base, "agents");
        if (!existsSync(dir))
            continue;
        for (const f of readdirSync(dir).filter((n) => n.endsWith(".md")).sort()) {
            const name = f.replace(/\.md$/, "");
            if (seen.has(name))
                continue;
            seen.add(name);
            const md = readFileSync(join(dir, f), "utf-8");
            const how = /reviewer|auditor/.test(name)
                ? "Review in a fresh context (a subagent), not the one that wrote the work, and submit the review with workflow_submit on the review step (or skill_run skill qe-design / qe-generate, action qe_review_save)."
                : "Submit your output with workflow_submit on the current step (workflow_status shows it).";
            server.registerPrompt(`agent-${name}`, { title: `Agent: ${name}`, description: frontField(md, "description"), argsSchema: AppArgs }, ({ app, notes }) => ({
                messages: [{ role: "user", content: { type: "text", text: `${header(app, how)}${notes ? `Task: ${notes}\n\n` : ""}${stripFront(md)}` } }]
            }));
        }
    }
}
