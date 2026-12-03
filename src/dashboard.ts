// Created 2026-12-03 22:34 IST by agentic-qe-mcp 0.1.0.
// Live dashboard (SPEC-054): a read-only page on 127.0.0.1 for one repository. It shows each run's gates, the coverage
// check of every gate, the ledger state, the documents per phase and the run's progress log, and pushes a refresh
// (server-sent events) when a file under qe-output/ or the progress folder changes. Access needs the key from the
// qe_dashboard result (kept in an HttpOnly cookie); requests for any other Host are refused (DNS rebinding).
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, watch, type FSWatcher } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { homedir } from "node:os";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { PHASES } from "./vendor/layout.ts";
import { buildCoverage, checkGate } from "./engine/coverage.ts";
import { progressDir, progressFile, readProgress, scopeOf } from "./engine/progress.ts";
import { gateStatus, GATE_NAMES, readRun, verifyLedger } from "./engine/state.ts";
import { appRel, checkApp, inside, OUT, phaseRel, resolveRoot } from "./engine/workspace.ts";
import { done, guarded, rootArg, ToolOut, WRITE } from "./tools/common.ts";

interface Running { server: Server; port: number; key: string; watchers: FSWatcher[]; clients: Set<ServerResponse> }
const running = new Map<string, Running>();

/** A path for the page: relative to the root, or with the home folder as ~, so the page shows no account name. */
const shortPath = (root: string, p: string | null) => !p ? null : p.startsWith(root + "/") ? p.slice(root.length + 1) : p.startsWith(homedir() + "/") ? "~" + p.slice(homedir().length) : p;

const apps = (root: string) => existsSync(join(root, OUT)) ? readdirSync(join(root, OUT)).filter((a) => existsSync(join(root, OUT, a, "run.json"))).sort() : [];

export function stateOf(root: string, app: string) {
  const run = readRun(root, app);
  if (!run) return null;
  const cov = buildCoverage(root, app);
  const gates = gateStatus(root, app);
  return {
    app, run, ledger: verifyLedger(root, app), scope: scopeOf(), progressFile: shortPath(root, progressFile(root, app)),
    gates: [0, 1, 2, 3, 4, 5].map((g) => ({ gate: g, name: GATE_NAMES[g], ...gates[g], check: g ? checkGate(cov, g) : null })),
    counts: { requirements: cov.requirements.length, scenarios: cov.scenarios.length, cases: cov.cases.length, tests: cov.tests.length, results: Object.keys(cov.results).length, passed: Object.values(cov.results).filter((r) => r === "PASS").length, failed: Object.values(cov.results).filter((r) => r === "FAIL").length },
    phases: PHASES.map((p) => { const d = join(root, phaseRel(app, p.id)); return { id: p.id, dir: p.dir, title: p.title, gate: p.gate ?? null, files: existsSync(d) ? readdirSync(d).filter((n) => /\.(json|md|csv)$/.test(n)).sort() : [] }; }),
    progress: readProgress(root, app, 100)
  };
}

const sameKey = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieKey = (req: IncomingMessage) => /(?:^|;\s*)aqe_dash=([a-f0-9]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "";
const HEADERS = { "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };

function send(res: ServerResponse, code: number, type: string, body: string) { res.writeHead(code, { ...HEADERS, "Content-Type": type }); res.end(body); }

function handler(root: string, st: () => Running) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const r = st(), url = new URL(req.url ?? "/", "http://127.0.0.1");
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${r.port}` && host !== `localhost:${r.port}`) return send(res, 421, "text/plain", "wrong host");
    if (req.method !== "GET") return send(res, 405, "text/plain", "read-only");
    const k = url.searchParams.get("key");
    if (url.pathname === "/" && k) {
      if (!sameKey(k, r.key)) return send(res, 403, "text/plain", "wrong key");
      res.writeHead(303, { ...HEADERS, "Set-Cookie": `aqe_dash=${r.key}; HttpOnly; SameSite=Strict; Path=/`, Location: "/" }); return res.end();
    }
    if (!sameKey(cookieKey(req), r.key)) return send(res, 403, "text/plain", "open the link that qe_dashboard returned");
    try {
      if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", PAGE);
      if (url.pathname === "/app.js") return send(res, 200, "text/javascript; charset=utf-8", SCRIPT);
      if (url.pathname === "/app.css") return send(res, 200, "text/css; charset=utf-8", STYLE);
      if (url.pathname === "/api/apps") return send(res, 200, "application/json", JSON.stringify({ root, apps: apps(root) }));
      if (url.pathname === "/api/state") { const s = stateOf(root, checkApp(url.searchParams.get("app") ?? "")); return s ? send(res, 200, "application/json", JSON.stringify(s)) : send(res, 404, "text/plain", "no such run"); }
      if (url.pathname === "/api/doc") {
        const app = checkApp(url.searchParams.get("app") ?? ""), phase = url.searchParams.get("phase") ?? "", file = url.searchParams.get("file") ?? "";
        if (!/^[\w.-]+\.(json|md|csv)$/.test(file) || !PHASES.some((p) => p.id === phase)) return send(res, 400, "text/plain", "bad document");
        const abs = inside(root, `${phaseRel(app, phase)}/${file}`);
        return existsSync(abs) && statSync(abs).isFile() ? send(res, 200, "text/plain; charset=utf-8", readFileSync(abs, "utf-8")) : send(res, 404, "text/plain", "not found");
      }
      if (url.pathname === "/api/events") {
        res.writeHead(200, { ...HEADERS, "Content-Type": "text/event-stream", Connection: "keep-alive" });
        res.write("retry: 2000\n\n");
        r.clients.add(res); req.on("close", () => r.clients.delete(res));
        return;
      }
      send(res, 404, "text/plain", "not found");
    } catch (e: any) { send(res, 400, "text/plain", (e.reasons ?? [String(e.message ?? e)]).join("\n")); }
  };
}

/** Starts (or reuses) the dashboard for a root. Port 0 picks a free one. */
export async function startDashboard(root: string, port = Number(process.env.AGENTIC_QE_MCP_DASHBOARD_PORT ?? 4180)): Promise<{ url: string; port: number; reused: boolean }> {
  const old = running.get(root);
  if (old) return { url: `http://127.0.0.1:${old.port}/?key=${old.key}`, port: old.port, reused: true };
  const st: Running = { server: undefined as any, port: 0, key: randomBytes(24).toString("hex"), watchers: [], clients: new Set() };
  st.server = createServer(handler(root, () => st));
  for (let p = port, tries = 0; ; p = p ? p + 1 : 0, tries++) {
    try { await new Promise<void>((ok, bad) => { st.server.once("error", bad); st.server.listen(p, "127.0.0.1", () => { st.server.off("error", bad); ok(); }); }); break; }
    catch (e: any) { if (e.code !== "EADDRINUSE" || tries >= 10) throw e; }
  }
  st.port = (st.server.address() as any).port;
  let timer: NodeJS.Timeout | undefined;
  const ping = () => { clearTimeout(timer); timer = setTimeout(() => { for (const c of st.clients) c.write(`event: change\ndata: ${Date.now()}\n\n`); }, 150); };
  for (const d of [join(root, OUT), progressDir(root)]) {
    try { if (existsSync(d)) st.watchers.push(watch(d, { recursive: true }, ping)); } catch { /* recursive watch missing on this platform: the page also polls */ }
  }
  st.server.unref();
  running.set(root, st);
  return { url: `http://127.0.0.1:${st.port}/?key=${st.key}`, port: st.port, reused: false };
}

export function stopDashboards() { for (const [k, r] of running) { r.watchers.forEach((w) => w.close()); r.clients.forEach((c) => c.end()); r.server.close(); running.delete(k); } }

export function registerDashboard(server: McpServer) {
  server.registerTool("qe_dashboard", {
    title: "Open the live dashboard",
    description: "Starts a read-only dashboard on 127.0.0.1 for the repository (or returns the one already running) and returns its link. It shows every run's gates, coverage checks, ledger, documents and progress log, and refreshes when files change. Give the link to the person; it carries an access key, so do not paste it anywhere else.",
    inputSchema: z.object({ root: rootArg, app: z.string().optional().describe("Run to show first"), port: z.number().int().min(0).max(65535).optional().describe("Default 4180 (AGENTIC_QE_MCP_DASHBOARD_PORT); 0 picks a free port") }),
    outputSchema: ToolOut, annotations: WRITE
  }, guarded("qe_dashboard", async ({ root: r, app, port }) => {
    const root = resolveRoot(r);
    const d = await startDashboard(root, port);
    const url = app ? `${d.url}#${checkApp(app)}` : d.url;
    return done({ ok: true, app: app ?? "", message: `Dashboard ${d.reused ? "already running" : "started"} on 127.0.0.1:${d.port} for ${root}. Open: ${url}`, files: [], data: { url, port: d.port } });
  }));
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>agentic-qe dashboard</title><link rel="stylesheet" href="/app.css"><script src="/app.js" defer></script></head>
<body>
<header><h1>agentic-qe</h1><label>Run <select id="app" aria-label="Run"></select></label><span id="live" class="pill">connecting</span></header>
<main>
<section id="summary" aria-label="Summary"></section>
<section><h2>Gates</h2><ol id="gates" class="gates"></ol></section>
<section><h2>Coverage</h2><div id="counts" class="counts"></div></section>
<section class="split"><div><h2>Documents</h2><div id="phases"></div></div><div><h2 id="doc-title">Document</h2><pre id="doc" tabindex="0">Pick a document.</pre></div></section>
<section><h2>Progress log</h2><p id="progress-file" class="muted"></p><table id="progress"><thead><tr><th>#</th><th>time</th><th>tool</th><th>outcome</th><th>ms</th><th>message</th></tr></thead><tbody></tbody></table></section>
</main></body></html>`;

const STYLE = `:root{--bg:#f7f7f5;--fg:#1d1d1b;--muted:#6b6b66;--card:#fff;--line:#e3e2dc;--ok:#1f7a4d;--bad:#b3261e;--warn:#9a6700;--wait:#5b5b56}
@media (prefers-color-scheme:dark){:root{--bg:#161614;--fg:#ecebe6;--muted:#a3a29b;--card:#20201e;--line:#34332f;--ok:#4cc38a;--bad:#ff8a80;--warn:#e3b341;--wait:#a3a29b}}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;gap:16px;align-items:center;padding:12px 24px;border-bottom:1px solid var(--line);background:var(--card);position:sticky;top:0;z-index:1}
h1{font-size:18px;margin:0}h2{font-size:15px;margin:0 0 8px}main{padding:16px 24px;display:grid;gap:20px;max-width:1300px}
select{font:inherit;padding:4px 8px}.pill{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:12px;color:var(--muted)}
.pill.on{color:var(--ok);border-color:var(--ok)}.muted{color:var(--muted)}
.gates{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.gate{background:var(--card);border:1px solid var(--line);border-left:5px solid var(--wait);border-radius:8px;padding:10px 12px}
.gate[data-state=APPROVED]{border-left-color:var(--ok)}.gate[data-state=REJECTED]{border-left-color:var(--bad)}.gate[data-state=CHANGED]{border-left-color:var(--warn)}
.gate b{display:block}.gate .state{font-weight:600}.gate ul{margin:6px 0 0;padding-left:16px;font-size:12px;color:var(--muted)}
.counts{display:flex;flex-wrap:wrap;gap:10px}.count{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px 14px;min-width:110px}.count b{display:block;font-size:20px}
.split{display:grid;grid-template-columns:minmax(240px,1fr) 2fr;gap:16px}@media (max-width:800px){.split{grid-template-columns:1fr}}
.phase{margin-bottom:8px}.phase strong{display:block}.phase button{display:inline-block;margin-right:10px;background:none;border:0;padding:2px 0;color:inherit;cursor:pointer;text-decoration:underline;font:inherit}
pre{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px;max-height:480px;overflow:auto;white-space:pre-wrap;margin:0}
table{border-collapse:collapse;width:100%;background:var(--card)}th,td{border-bottom:1px solid var(--line);padding:4px 8px;text-align:left;vertical-align:top;font-size:13px}
td.ok{color:var(--ok)}td.refused,td.not-ok{color:var(--bad)}td.waiting-for-person{color:var(--warn)}
#summary{display:flex;gap:16px;flex-wrap:wrap}#summary span{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 12px}`;

const SCRIPT = `const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k === "text" ? (e.textContent = v) : e.setAttribute(k, v); e.append(...kids); return e; };
let app = decodeURIComponent(location.hash.slice(1));
async function json(u) { const r = await fetch(u); if (!r.ok) throw new Error(await r.text()); return r.json(); }
async function loadApps() {
  const { apps } = await json("/api/apps");
  const sel = $("#app"); sel.replaceChildren(...apps.map((a) => el("option", { value: a, text: a })));
  if (!apps.includes(app)) app = apps[0] ?? "";
  sel.value = app;
}
async function render() {
  if (!app) { $("#summary").replaceChildren(el("span", { text: "No run yet: start one with qe_start." })); return; }
  const s = await json("/api/state?app=" + encodeURIComponent(app));
  $("#summary").replaceChildren(
    el("span", { text: "Mode: " + s.run.mode }), el("span", { text: "Scope: " + s.run.scope }), el("span", { text: "Run id: " + (s.run.run_id ?? "-") }),
    el("span", { id: "ledger", "data-ok": String(s.ledger.ok), text: s.ledger.ok ? "Ledger intact (" + s.ledger.entries + " entries)" : "Ledger BROKEN at line " + s.ledger.brokenAt }));
  $("#gates").replaceChildren(...s.gates.map((g) => el("li", { class: "gate", "data-gate": String(g.gate), "data-state": g.state },
    el("b", { text: "Gate " + g.gate + " · " + g.name }), el("span", { class: "state", text: g.state }),
    el("div", { class: "muted", text: g.approver ? "by " + g.approver + " · " + g.at.replace("T", " ").slice(0, 16) : "" }),
    g.check ? el("div", { class: "muted", text: "check: " + (g.check.ok ? "PASS" : "FAIL (" + g.check.gaps.length + " gaps)") }) : "",
    g.check && !g.check.ok ? el("ul", {}, ...g.check.gaps.slice(0, 3).map((x) => el("li", { text: x }))) : "")));
  $("#counts").replaceChildren(...Object.entries(s.counts).map(([k, v]) => el("div", { class: "count", "data-count": k }, el("b", { text: String(v) }), el("span", { text: k }))));
  $("#phases").replaceChildren(...s.phases.filter((p) => p.files.length).map((p) => el("div", { class: "phase" }, el("strong", { text: p.dir }),
    ...p.files.map((f) => { const b = el("button", { type: "button", text: f }); b.onclick = () => showDoc(p.id, f); return b; }))));
  $("#progress-file").textContent = s.progressFile ? "Log: " + s.progressFile : "";
  $("#progress tbody").replaceChildren(...s.progress.slice().reverse().map((e) => el("tr", { "data-tool": e.tool },
    el("td", { text: String(e.seq) }), el("td", { text: e.at.slice(11, 19) }), el("td", { text: e.tool }), el("td", { class: e.outcome, text: e.outcome }), el("td", { text: String(e.duration_ms) }), el("td", { text: e.message }))));
}
async function showDoc(phase, file) {
  $("#doc-title").textContent = phase + "/" + file;
  const r = await fetch("/api/doc?app=" + encodeURIComponent(app) + "&phase=" + phase + "&file=" + encodeURIComponent(file));
  $("#doc").textContent = await r.text();
}
$("#app").onchange = (e) => { app = e.target.value; location.hash = app; render(); };
const es = new EventSource("/api/events");
es.onopen = () => { $("#live").textContent = "live"; $("#live").classList.add("on"); };
es.onerror = () => { $("#live").textContent = "reconnecting"; $("#live").classList.remove("on"); };
es.addEventListener("change", async () => { await loadApps(); render(); });
setInterval(() => render().catch(() => {}), 15000);
loadApps().then(render);`;
