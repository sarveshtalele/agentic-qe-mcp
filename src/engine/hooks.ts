// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Hooks as data, like the plugin's hooks/hooks.json. hooks/hooks.json maps an event to hook modules:
//   { "hooks": { "step.before": [{ "module": "./order.mjs" }], "script.after": [{ "module": "./ledger.mjs" }] } }
// A hook module's default export receives the event and may return { deny: "reason" } to stop a *.before event.
// Events: step.before, step.after (a skill action or workflow step), script.before, script.after (a skill script).
// Hooks load from the package's hooks/ and, only when the person sets AGENTIC_QE_MCP_EXTRA_DIR, from <extra>/hooks/.
// A *.before hook that throws denies (fail closed); a *.after hook that throws is logged and ignored.
// event.ledger(detail) appends to the run's ledger only once the run exists (Gate 0 approved).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { contentDirs } from "./skills.ts";
import { appendLedger, readRun } from "./state.ts";
import { findSecret } from "./workspace.ts";
import { isInside } from "../vendor/util.ts";

export const EVENTS = ["step.before", "step.after", "script.before", "script.after"] as const;
export type HookEvent = (typeof EVENTS)[number];
export type HookPayload = {
  event: HookEvent; root: string; app?: string; workflow?: string; step?: string; skill?: string; action?: string;
  script?: string; args?: unknown; ok?: boolean; message?: string;
};
type HookFn = (e: HookPayload & { ledger: (detail: Record<string, unknown>) => void; findSecret: (text: string) => string | null }) => unknown;
export type LoadedHook = { event: HookEvent; module: string; fn: HookFn };

let cache: Promise<LoadedHook[]> | undefined;

export function loadHooks(dirs = contentDirs()): Promise<LoadedHook[]> {
  return (cache ??= (async () => {
    const out: LoadedHook[] = [];
    for (const base of dirs) {
      const file = join(base, "hooks", "hooks.json");
      if (!existsSync(file)) continue;
      const spec = JSON.parse(readFileSync(file, "utf-8")).hooks ?? {};
      for (const [event, list] of Object.entries(spec) as [string, { module: string }[]][]) {
        if (!(EVENTS as readonly string[]).includes(event)) throw new Error(`${file}: unknown event ${event} (known: ${EVENTS.join(", ")})`);
        for (const h of list) {
          const abs = resolve(dirname(file), h.module);
          if (!isInside(dirname(file), abs)) throw new Error(`${file}: hook ${h.module} is outside its hooks folder`);
          const mod = await import(pathToFileURL(abs).href);
          if (typeof mod.default !== "function") throw new Error(`${h.module}: the default export must be a function`);
          out.push({ event: event as HookEvent, module: h.module, fn: mod.default });
        }
      }
    }
    return out;
  })());
}

/** Runs the hooks for an event. For *.before events, returns the first denial; otherwise null. */
export async function dispatch(p: HookPayload): Promise<string | null> {
  const before = p.event.endsWith(".before");
  for (const h of (await loadHooks()).filter((x) => x.event === p.event)) {
    try {
      const r: any = await h.fn({ ...p, findSecret, ledger: (detail) => { if (p.app && readRun(p.root, p.app)) appendLedger(p.root, p.app, { event: "hook", detail: { hook: h.module, on: p.event, ...detail } }); } });
      if (before && r?.deny) return `${h.module}: ${r.deny}`;
    } catch (e) {
      if (before) return `${h.module} failed: ${(e as Error).message}`;
      console.error(`agentic-qe-mcp: hook ${h.module} on ${p.event}:`, (e as Error).message);
    }
  }
  return null;
}
