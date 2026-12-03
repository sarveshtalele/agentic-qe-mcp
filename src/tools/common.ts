// Created 2026-12-03 22:11 IST by agentic-qe-mcp 0.1.0.
// What every tool shares: one output schema (SPEC-003), rule errors as isError results (SPEC-004), and the
// elicitation helper that asks the person, not the model, for approvals and consent (SPEC-022, SPEC-042, SPEC-044).
import { acceptedContent, inputRequired, inputResponse, type CallToolResult, type InputRequiredResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { createHash } from "node:crypto";
import { resolveRoot, RuleError } from "../engine/workspace.ts";
import { logProgress } from "../engine/progress.ts";
import type { GateCheck } from "../engine/coverage.ts";

export const ToolOut = z.object({
  ok: z.boolean().describe("true when the step completed"),
  app: z.string(),
  message: z.string().describe("what happened, for the person"),
  files: z.array(z.string()).describe("documents written, relative to the root (each JSON has a .md twin)"),
  next: z.string().optional().describe("the next tool or prompt to run"),
  gate: z.object({ gate: z.number(), ok: z.boolean(), gaps: z.array(z.string()) }).optional(),
  data: z.record(z.string(), z.unknown()).optional()
});
export type ToolOut = z.infer<typeof ToolOut>;
export type Result = CallToolResult | InputRequiredResult;

export const appArg = z.string().describe("Application name; names qe-output/<app>/ (letters, digits, . _ -)");
export const rootArg = z.string().optional().describe("Absolute path of the repository under test. Default: QE_ROOT, then CLAUDE_PROJECT_DIR, then the working directory");

export function done(o: ToolOut): CallToolResult {
  const lines = [o.message, ...(o.files.length ? ["Files:", ...o.files.map((f) => `- ${f}`)] : []), ...(o.gate ? [`Gate ${o.gate.gate} check: ${o.gate.ok ? "PASS" : "FAIL"}`, ...o.gate.gaps.map((g) => `- ${g}`)] : []), ...(o.next ? [`Next: ${o.next}`] : [])];
  return { content: [{ type: "text", text: lines.join("\n") }], structuredContent: o };
}

export const refused = (reasons: string[]): CallToolResult => ({ content: [{ type: "text", text: `Refused:\n- ${reasons.join("\n- ")}` }], isError: true });

export const gateOut = (c: GateCheck) => ({ gate: c.gate, ok: c.ok, gaps: c.gaps });

/** Run limits (SPEC-062): arguments of one call, and calls per tool per minute in this server process. */
export const LIMITS = { argsBytes: 4 * 1024 * 1024, callsPerMinute: 120 };
const recent = new Map<string, number[]>();

function overLimit(tool: string, args: unknown): string | null {
  if (Buffer.byteLength(JSON.stringify(args ?? {})) > LIMITS.argsBytes) return `the arguments are over ${LIMITS.argsBytes / 1024 / 1024} MB: send fewer files per call`;
  const now = Date.now(), calls = (recent.get(tool) ?? []).filter((t) => now - t < 60_000);
  calls.push(now); recent.set(tool, calls);
  return calls.length > LIMITS.callsPerMinute ? `${tool} was called more than ${LIMITS.callsPerMinute} times in a minute: slow down` : null;
}

/**
 * Wraps a handler: run limits first, then RuleError and any other failure become an isError result the model can read
 * and act on, and every call on an existing run is appended to that run's progress log (SPEC-026, SPEC-063).
 */
export function guarded<A>(tool: string, fn: (args: A, ctx: any) => Promise<Result> | Result) {
  return async (args: A, ctx: any): Promise<Result> => {
    const t0 = Date.now();
    const limit = overLimit(tool, args);
    let res: Result;
    if (limit) res = refused([limit]);
    else {
      try { res = await fn(args, ctx); }
      catch (e) { res = refused(e instanceof RuleError ? e.reasons : [String((e as Error)?.message ?? e)]); }
    }
    audit(tool, args as any, res, Date.now() - t0);
    return res;
  };
}

function audit(tool: string, args: { app?: string; root?: string; gate?: number } | undefined, res: Result, ms: number): void {
  try {
    if (!args?.app) return;
    const root = resolveRoot(args.root);
    const r = res as any, out = r.structuredContent as ToolOut | undefined;
    const outcome = r.resultType === "input_required" || r.inputRequests ? "waiting-for-person" : r.isError ? "refused" : out?.ok === false ? "not-ok" : "ok";
    const text = String(r.content?.[0]?.text ?? out?.message ?? "");
    logProgress(root, args.app, {
      tool, outcome, duration_ms: ms, args_sha256: createHash("sha256").update(JSON.stringify(args)).digest("hex"),
      ...(args.gate !== undefined ? { gate: args.gate } : {}), files: out?.files?.length ?? 0, message: text.split("\n").slice(0, 3).join(" ").slice(0, 300)
    });
  } catch (e) { console.error("agentic-qe-mcp: progress log:", (e as Error).message); }
}

/**
 * Asks the person through an elicitation form (input_required). Returns the validated answer, or `pending`: the
 * input_required result to return now, or a refusal when the person declined or cancelled. The handler runs again on
 * the client's retry, so everything before this call must be free of side effects.
 */
export function ask<S extends z.ZodObject<any>>(ctx: any, key: string, message: string, schema: S): { answer?: z.infer<S>; pending?: Result } {
  const responses = ctx?.mcpReq?.inputResponses;
  const view = inputResponse(responses, key);
  if (view.kind === "elicit" && view.action !== "accept") return { pending: refused([`the person answered "${view.action}": nothing was changed`]) };
  const answer = acceptedContent(responses, key, schema) as z.infer<S> | undefined;
  if (answer !== undefined) return { answer };
  return { pending: inputRequired({ inputRequests: { [key]: inputRequired.elicit({ message, requestedSchema: schema }) } }) };
}

export const ConsentForm = z.object({ consent: z.boolean().meta({ title: "Yes, go ahead" }) });
export const GateForm = z.object({
  decision: z.enum(["approve", "reject"]).meta({ title: "Decision" }),
  approver: z.string().meta({ title: "Your name (recorded in the ledger)" })
});

export const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;
export const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true } as const;
export const WRITE_ONCE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false } as const;
