var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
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
import { contentDirs } from "./skills.js";
import { appendLedger, readRun } from "./state.js";
import { findSecret } from "./workspace.js";
import { isInside } from "../vendor/util.js";
export const EVENTS = ["step.before", "step.after", "script.before", "script.after"];
let cache;
export function loadHooks(dirs = contentDirs()) {
    return (cache ??= (async () => {
        const out = [];
        for (const base of dirs) {
            const file = join(base, "hooks", "hooks.json");
            if (!existsSync(file))
                continue;
            const spec = JSON.parse(readFileSync(file, "utf-8")).hooks ?? {};
            for (const [event, list] of Object.entries(spec)) {
                if (!EVENTS.includes(event))
                    throw new Error(`${file}: unknown event ${event} (known: ${EVENTS.join(", ")})`);
                for (const h of list) {
                    const abs = resolve(dirname(file), h.module);
                    if (!isInside(dirname(file), abs))
                        throw new Error(`${file}: hook ${h.module} is outside its hooks folder`);
                    const mod = await import(__rewriteRelativeImportExtension(pathToFileURL(abs).href));
                    if (typeof mod.default !== "function")
                        throw new Error(`${h.module}: the default export must be a function`);
                    out.push({ event: event, module: h.module, fn: mod.default });
                }
            }
        }
        return out;
    })());
}
/** Runs the hooks for an event. For *.before events, returns the first denial; otherwise null. */
export async function dispatch(p) {
    const before = p.event.endsWith(".before");
    for (const h of (await loadHooks()).filter((x) => x.event === p.event)) {
        try {
            const r = await h.fn({ ...p, findSecret, ledger: (detail) => { if (p.app && readRun(p.root, p.app))
                    appendLedger(p.root, p.app, { event: "hook", detail: { hook: h.module, on: p.event, ...detail } }); } });
            if (before && r?.deny)
                return `${h.module}: ${r.deny}`;
        }
        catch (e) {
            if (before)
                return `${h.module} failed: ${e.message}`;
            console.error(`agentic-qe-mcp: hook ${h.module} on ${p.event}:`, e.message);
        }
    }
    return null;
}
