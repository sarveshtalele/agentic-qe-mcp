// Created 2026-12-03 22:20 IST by agentic-qe-mcp 0.1.0.
// Per-run progress log (SPEC-026): one JSONL file per QE run, one line per tool call on that run, written where the
// install scope says. The server cannot see which Claude Code scope launched it, so the install command passes
// AGENTIC_QE_MCP_SCOPE (user, project or local; default project):
//   user    -> ~/.agentic-qe-mcp/runs/<repo>-<hash>/<app>-<runId>.progress.jsonl
//   project -> <root>/.agentic-qe-mcp/runs/<app>-<runId>.progress.jsonl
//   local   -> <root>/.agentic-qe-mcp/local/runs/<app>-<runId>.progress.jsonl (a .gitignore keeps it out of git)
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { readRun } from "./state.ts";
import { localIso } from "./workspace.ts";

export type Scope = "user" | "project" | "local";
export const scopeOf = (env = process.env): Scope => (["user", "project", "local"].includes(String(env.AGENTIC_QE_MCP_SCOPE)) ? (env.AGENTIC_QE_MCP_SCOPE as Scope) : "project");

export interface ProgressEntry {
  at: string; seq: number; run_id: string; app: string; tool: string;
  outcome: "ok" | "not-ok" | "refused" | "waiting-for-person";
  duration_ms: number; args_sha256: string; gate?: number; files: number; message: string;
}

/** Folder of the progress logs for a repository root, by scope. */
export function progressDir(root: string, scope: Scope = scopeOf(), home = process.env.AGENTIC_QE_MCP_HOME || homedir()): string {
  if (scope === "user") return join(home, ".agentic-qe-mcp", "runs", `${basename(root)}-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);
  return join(root, ".agentic-qe-mcp", ...(scope === "local" ? ["local"] : []), "runs");
}

export function progressFile(root: string, app: string): string | null {
  const run = readRun(root, app);
  return run?.run_id ? join(progressDir(root), `${app}-${run.run_id}.progress.jsonl`) : null;
}

/** Appends one entry for a call on an existing run; calls with no run (or before qe_start completes) are not logged. */
export function logProgress(root: string, app: string, e: Omit<ProgressEntry, "at" | "seq" | "run_id" | "app">): void {
  const f = progressFile(root, app);
  if (!f) return;
  const dir = join(f, "..");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    if (scopeOf() === "local") writeFileSync(join(dir, "..", ".gitignore"), "# agentic-qe-mcp local-scope run logs stay on this machine\n*\n");
  }
  const seq = existsSync(f) ? readFileSync(f, "utf-8").split("\n").filter(Boolean).length + 1 : 1;
  appendFileSync(f, JSON.stringify({ at: localIso(), seq, run_id: readRun(root, app)!.run_id, app, ...e }) + "\n");
}

export function readProgress(root: string, app: string, last = 200): ProgressEntry[] {
  const f = progressFile(root, app);
  if (!f || !existsSync(f)) return [];
  return readFileSync(f, "utf-8").split("\n").filter(Boolean).slice(-last).map((l) => JSON.parse(l));
}
