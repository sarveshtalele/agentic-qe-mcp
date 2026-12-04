// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// The action registry. The lifecycle code in src/tools/ (start, discover, requirements, plan, design, reviews, tests,
// execution, healing, trace, sync, sign-off, gates, status, doctor) registers its handlers here through the same
// registerTool(name, config, handler) call it used on the MCP server, so none of it changed. Skills name the actions
// they use (skill.json); skill_run and the workflow runner call them. Each handler is already wrapped by `guarded`
// (limits, refusals, progress log) and asks the person through forms itself.
import * as z from "zod/v4";
import type { Result } from "../tools/common.ts";
import { registerLifecycle } from "../tools/lifecycle.ts";
import { registerAnalysis } from "../tools/analysis.ts";
import { registerBuild } from "../tools/build.ts";

export type Action = {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject<any>;
  annotations: Record<string, boolean>;
  run: (args: any, ctx: any) => Promise<Result>;
};

const registry = new Map<string, Action>();
const recorder = {
  registerTool(name: string, config: any, run: Action["run"]) {
    registry.set(name, { name, title: config.title, description: config.description, input: config.inputSchema, annotations: config.annotations ?? {}, run });
  }
};
registerLifecycle(recorder as any);
registerAnalysis(recorder as any);
registerBuild(recorder as any);

export const actions: ReadonlyMap<string, Action> = registry;

/** The action's input as JSON Schema, without app and root (the caller passes those once). */
export function inputSchemaOf(a: Action): unknown {
  const shape = { ...a.input.shape };
  delete shape.app; delete shape.root;
  return z.toJSONSchema(z.object(shape), { io: "input", unrepresentable: "any" });
}
