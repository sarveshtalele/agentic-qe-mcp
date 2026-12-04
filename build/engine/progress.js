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
import { readRun } from "./state.js";
import { localIso } from "./workspace.js";
export const scopeOf = (env = process.env) => (["user", "project", "local"].includes(String(env.AGENTIC_QE_MCP_SCOPE)) ? env.AGENTIC_QE_MCP_SCOPE : "project");
/** Folder of the progress logs for a repository root, by scope. */
export function progressDir(root, scope = scopeOf(), home = process.env.AGENTIC_QE_MCP_HOME || homedir()) {
    if (scope === "user")
        return join(home, ".agentic-qe-mcp", "runs", `${basename(root)}-${createHash("sha256").update(root).digest("hex").slice(0, 8)}`);
    return join(root, ".agentic-qe-mcp", ...(scope === "local" ? ["local"] : []), "runs");
}
export function progressFile(root, app) {
    const run = readRun(root, app);
    return run?.run_id ? join(progressDir(root), `${app}-${run.run_id}.progress.jsonl`) : null;
}
/** Appends one entry for a call on an existing run; calls with no run (or before qe_start completes) are not logged. */
export function logProgress(root, app, e) {
    const f = progressFile(root, app);
    if (!f)
        return;
    const dir = join(f, "..");
    if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
        if (scopeOf() === "local")
            writeFileSync(join(dir, "..", ".gitignore"), "# agentic-qe-mcp local-scope run logs stay on this machine\n*\n");
    }
    const seq = existsSync(f) ? readFileSync(f, "utf-8").split("\n").filter(Boolean).length + 1 : 1;
    appendFileSync(f, JSON.stringify({ at: localIso(), seq, run_id: readRun(root, app).run_id, app, ...e }) + "\n");
}
export function readProgress(root, app, last = 200) {
    const f = progressFile(root, app);
    if (!f || !existsSync(f))
        return [];
    return readFileSync(f, "utf-8").split("\n").filter(Boolean).slice(-last).map((l) => JSON.parse(l));
}
