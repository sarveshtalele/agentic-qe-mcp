// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// The action registry. The lifecycle code in src/tools/ (start, discover, requirements, plan, design, reviews, tests,
// execution, healing, trace, sync, sign-off, gates, status, doctor) registers its handlers here through the same
// registerTool(name, config, handler) call it used on the MCP server, so none of it changed. Skills name the actions
// they use (skill.json); skill_run and the workflow runner call them. Each handler is already wrapped by `guarded`
// (limits, refusals, progress log) and asks the person through forms itself.
import * as z from "zod/v4";
import { registerLifecycle } from "../tools/lifecycle.js";
import { registerAnalysis } from "../tools/analysis.js";
import { registerBuild } from "../tools/build.js";
const registry = new Map();
const recorder = {
    registerTool(name, config, run) {
        registry.set(name, { name, title: config.title, description: config.description, input: config.inputSchema, annotations: config.annotations ?? {}, run });
    }
};
registerLifecycle(recorder);
registerAnalysis(recorder);
registerBuild(recorder);
export const actions = registry;
/** The action's input as JSON Schema, without app and root (the caller passes those once). */
export function inputSchemaOf(a) {
    const shape = { ...a.input.shape };
    delete shape.app;
    delete shape.root;
    return z.toJSONSchema(z.object(shape), { io: "input", unrepresentable: "any" });
}
