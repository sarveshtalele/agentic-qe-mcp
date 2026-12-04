// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Since 0.3.0 the lifecycle actions are not tools: they run through skill_run {skill, action, input}. The tests keep
// calling actions by name; this maps each action to the first skill (skills/*/skill.json) that lists it.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills");
const DIRECT = new Set(["qe_doctor", "qe_dashboard", "skill_list", "skill_run", "workflow_list", "workflow_status", "workflow_next", "workflow_submit"]);
export const skillOf = new Map();
for (const s of readdirSync(SKILLS).sort()) {
  const f = join(SKILLS, s, "skill.json");
  if (!existsSync(f)) continue;
  for (const a of JSON.parse(readFileSync(f, "utf-8")).actions ?? []) if (!skillOf.has(a)) skillOf.set(a, s);
}

/** The callTool request for an action or tool name with its arguments (app included). */
export function route(name, args) {
  if (DIRECT.has(name)) return { name, arguments: args };
  const skill = skillOf.get(name);
  if (!skill) throw new Error(`no skill lists the action ${name}`);
  const { app, ...input } = args;
  return { name: "skill_run", arguments: { skill, action: name, app, input } };
}
