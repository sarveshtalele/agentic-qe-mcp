// Bundled from the agentic-qe plugin's skills/executing-tests/scripts/mcp-evidence.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/executing-tests/scripts/mcp-evidence.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { resolve as resolve2 } from "node:path";
import { parseArgs } from "node:util";
import { spawn } from "node:child_process";

// ../hooks/src/hook-common.ts
import { readFileSync as readFileSync2, realpathSync as realpathSync2, lstatSync as lstatSync2, statSync as statSync2, mkdirSync as mkdirSync2, writeFileSync as writeFileSync2, renameSync, unlinkSync as unlinkSync2 } from "node:fs";
import { randomBytes as randomBytes2 } from "node:crypto";
import { join as join2, resolve, relative, isAbsolute as isAbsolute2, dirname as dirname2, basename as basename2 } from "node:path";
import { fileURLToPath } from "node:url";

// ../hooks/src/memory-logger.ts
import { existsSync, readFileSync, writeFileSync, mkdirSync, realpathSync, appendFileSync, openSync, closeSync, unlinkSync, statSync, lstatSync, readdirSync } from "node:fs";
import { join, dirname, basename, isAbsolute } from "node:path";
import { homedir, tmpdir } from "node:os";
import { createHash, createHmac, randomBytes } from "node:crypto";
var GENESIS = "0".repeat(64);
var sha16 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
var anchorId = (path, platform = process.platform) => sha16(platform === "win32" ? path.toLowerCase() : path);
var realOf = (root) => {
  try {
    return realpathSync(root);
  } catch {
    return root;
  }
};
var homeAnchorDir = (env = process.env) => join(env.HOME || env.USERPROFILE || homedir(), ".agentic-qe");
var pointerFile = (root, env = process.env) => join(homeAnchorDir(env), "pointers", `${anchorId(realOf(root))}.json`);
function hostDataDirs(env = process.env) {
  const base = join(env.CLAUDE_CONFIG_DIR || join(env.HOME || env.USERPROFILE || homedir(), ".claude"), "plugins", "data");
  try {
    return readdirSync(base).filter((n) => /^agentic-qe(?:[-_.]|$)/i.test(n)).sort().map((n) => join(base, n));
  } catch {
    return [];
  }
}
function anchorDirFor(root, env = process.env) {
  const fromHost = env.CLAUDE_PLUGIN_DATA || env.PLUGIN_DATA;
  if (fromHost) return fromHost;
  try {
    const dir = JSON.parse(readFileSync(pointerFile(root, env), "utf-8")).dir;
    if (typeof dir === "string" && isAbsolute(dir) && existsSync(join(dir, "anchors"))) return dir;
  } catch {
  }
  const r = realOf(root);
  const names = [`${anchorId(r)}.json`, `${sha16(r)}.json`];
  const home = homeAnchorDir(env);
  if (names.some((n) => existsSync(join(home, "anchors", n)))) return home;
  return hostDataDirs(env).find((d) => names.some((n) => existsSync(join(d, "anchors", n)))) ?? home;
}
function anchorFile(root, env = process.env) {
  const dir = join(anchorDirFor(root, env), "anchors"), r = realOf(root);
  const now = join(dir, `${anchorId(r)}.json`), before = join(dir, `${sha16(r)}.json`);
  return !existsSync(now) && existsSync(before) ? before : now;
}
function readAnchor(root, env = process.env) {
  try {
    const a = JSON.parse(readFileSync(anchorFile(root, env), "utf-8"));
    return Number.isInteger(a.count) ? { count: a.count, hash: String(a.hash) } : null;
  } catch {
    return null;
  }
}

// ../hooks/src/hook-common.ts
function projectRoot(input, env = process.env) {
  const proj = env.CLAUDE_PROJECT_DIR ? resolve(env.CLAUDE_PROJECT_DIR) : "";
  if (proj && input.cwd && !isInside(proj, resolve(input.cwd)) && !qeActive(proj, env)) {
    for (let d = resolve(input.cwd); ; d = dirname2(d)) {
      if (qeActive(d, env)) return d;
      if (dirname2(d) === d) break;
    }
    return resolve(input.cwd);
  }
  return proj || resolve(input.cwd || process.cwd());
}
function qeActive(root, env = process.env) {
  return lexists(join2(root, ".qe")) || (readAnchor(root, env)?.count ?? 0) > 0;
}
function isInside(root, abs) {
  const rel = relative(root, abs);
  return rel === "" || !rel.startsWith("..") && !isAbsolute2(rel);
}
function isMain(metaUrl) {
  return !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(metaUrl);
}
function lexists(p) {
  try {
    lstatSync2(p);
    return true;
  } catch {
    return false;
  }
}
function realRootOf(root) {
  try {
    return realpathSync2(root);
  } catch {
    return root;
  }
}
function resolveReal(root, p) {
  const abs = resolve(root, p);
  const tail = [];
  let cur = abs;
  for (; ; ) {
    try {
      return { abs, real: join2(realpathSync2(cur), ...tail), bad: false };
    } catch {
      if (lexists(cur)) return { abs, real: abs, bad: true };
      const up = dirname2(cur);
      if (up === cur) return { abs, real: abs, bad: true };
      tail.unshift(basename2(cur));
      cur = up;
    }
  }
}
function safeWrite(path, data, root, opts = {}) {
  const base = resolve(root);
  const abs = resolve(base, path);
  if (!isInside(base, abs) || abs === base) throw new Error(`refusing to write outside ${root}: ${path}`);
  for (let p = abs; p !== base && p !== dirname2(p); p = dirname2(p)) {
    if (lexists(p) && lstatSync2(p).isSymbolicLink()) throw new Error(`refusing to write through symlink: ${p}`);
  }
  const { real, bad } = resolveReal(base, abs);
  if (bad || !isInside(realRootOf(base), real)) throw new Error(`refusing to write outside ${root}: ${path}`);
  mkdirSync2(dirname2(abs), { recursive: true });
  const mode = opts.mode ?? (lexists(abs) ? statSync2(abs).mode & 511 : 420);
  const tmp = join2(dirname2(abs), `.${basename2(abs)}.${process.pid}.${randomBytes2(4).toString("hex")}.tmp`);
  try {
    writeFileSync2(tmp, data, { mode, flag: "wx" });
    renameSync(tmp, abs);
  } catch (e) {
    try {
      unlinkSync2(tmp);
    } catch {
    }
    throw e;
  }
}

// ../skills/executing-tests/scripts/mcp-evidence.ts
var DEFAULT_CMD = "npx -y @playwright/mcp@0.0.83 --headless --isolated";
var TIMEOUT_MS = 6e4;
var REQUIRED = ["browser_navigate", "browser_snapshot", "browser_take_screenshot"];
var frame = (msg) => JSON.stringify(msg) + "\n";
function parseLines(buf) {
  const parts = buf.split("\n");
  const rest = parts.pop() ?? "";
  const messages = [];
  for (const l of parts) {
    if (!l.trim()) continue;
    try {
      messages.push(JSON.parse(l));
    } catch {
    }
  }
  return { messages, rest };
}
var LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];
var hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return null;
  }
};
var portOf = (u) => Number(u.port || (u.protocol === "https:" ? 443 : 80));
var SENSITIVE_PORTS = /* @__PURE__ */ new Set([22, 2375, 2376, 2379, 3306, 5432, 6379, 9200, 10250, 11211, 27017]);
function allowedHosts(_extra = [], env = process.env) {
  const base = env.BASE_URL ? hostOf(env.BASE_URL) : null;
  return base ? [base] : LOCAL_HOSTS;
}
var planPorts = (plan) => [...new Set((Array.isArray(plan) ? plan : []).flatMap((e) => {
  try {
    const u = new URL(String(e?.url));
    return LOCAL_HOSTS.includes(u.hostname.replace(/^\[|\]$/g, "").toLowerCase()) ? [portOf(u)] : [];
  } catch {
    return [];
  }
}))];
function urlError(url, hosts, env = process.env, ports = []) {
  if (typeof url !== "string") return "url must be a string";
  let u;
  try {
    u = new URL(url);
  } catch {
    return "url is not a valid URL";
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return `url scheme '${u.protocol}' is not allowed (http/https only)`;
  const h = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hosts.includes(h)) return `host '${h}' is not allowed (only ${env.BASE_URL ? "the origin of BASE_URL" : "localhost"})`;
  const port = portOf(u);
  let base = null;
  try {
    base = env.BASE_URL ? new URL(env.BASE_URL) : null;
  } catch {
  }
  if (base) return port === portOf(base) ? null : `port ${port} is not allowed (BASE_URL's port is ${portOf(base)})`;
  if (port < 1024 || port > 65535 || SENSITIVE_PORTS.has(port) || !ports.includes(port)) return `loopback port ${port} is not allowed (use BASE_URL, or --port)`;
  return null;
}
var pageUrlOf = (text) => text.match(/Page URL:\s*(\S+)/i)?.[1] ?? null;
function finalUrlError(text, hosts, env = process.env, ports = []) {
  const final = pageUrlOf(text);
  if (!final || /^about:/i.test(final)) return null;
  const bad = urlError(final, hosts, env, ports);
  return bad ? `redirected to ${final}: ${bad}` : null;
}
var CASE_ID = /^[A-Za-z0-9._-]{1,64}$/;
function validatePlan(plan) {
  if (!Array.isArray(plan) || !plan.length) return ["plan must be a non-empty array"];
  return plan.flatMap((e, i) => {
    const bad = [];
    if (!e || typeof e.caseId !== "string" || !CASE_ID.test(e.caseId) || e.caseId === "." || e.caseId === "..") bad.push(`plan[${i}]: caseId must match ${CASE_ID}`);
    if (!e || typeof e.url !== "string" || !/^https?:\/\//i.test(e.url)) bad.push(`plan[${i}]: url must be http(s)`);
    return bad;
  });
}
function extractResult(result) {
  const content = Array.isArray(result?.content) ? result.content : [];
  const text = content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  if (result?.isError) throw new Error(text || "tool returned isError");
  const img = content.find((c) => c.type === "image" && typeof c.data === "string");
  return { text, image: img ? Buffer.from(img.data, "base64") : void 0 };
}
var Client = class {
  id = 0;
  buf = "";
  pending = /* @__PURE__ */ new Map();
  child;
  constructor(child) {
    this.child = child;
    child.stdout.on("data", (d) => {
      const { messages, rest } = parseLines(this.buf + d.toString());
      this.buf = rest;
      for (const m of messages) {
        const p = this.pending.get(m.id);
        if (!p) continue;
        this.pending.delete(m.id);
        m.error ? p.fail(new Error(m.error.message ?? "rpc error")) : p.ok(m.result);
      }
    });
    child.on("exit", (c) => this.pending.forEach((p) => p.fail(new Error(`MCP server exited (code ${c})`))));
    child.on("error", (e) => this.pending.forEach((p) => p.fail(e)));
  }
  request(method, params, timeoutMs = TIMEOUT_MS) {
    const id = ++this.id;
    return new Promise((ok, fail) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        fail(new Error(`timeout after ${timeoutMs / 1e3}s waiting for ${method}`));
      }, timeoutMs);
      this.pending.set(id, { ok: (r) => {
        clearTimeout(t);
        ok(r);
      }, fail: (e) => {
        clearTimeout(t);
        fail(e);
      } });
      this.child.stdin.write(frame({ jsonrpc: "2.0", id, method, params }));
    });
  }
  notify(method) {
    this.child.stdin.write(frame({ jsonrpc: "2.0", method }));
  }
  call(name, args) {
    return this.request("tools/call", { name, arguments: args });
  }
};
function checkCmd(cmd) {
  if (/[;&|`$<>(){}\\"'\n\r*?~!#]/.test(cmd)) throw new Error("AGENTIC_QE_MCP_CMD contains shell metacharacters; refusing to run it");
  return cmd;
}
async function captureEvidence(plan, outDir, cmd = process.env.AGENTIC_QE_MCP_CMD || DEFAULT_CMD, timeoutMs = TIMEOUT_MS, ports = [], root = projectRoot({})) {
  const errors = validatePlan(plan);
  if (errors.length) throw new Error(errors.join("\n"));
  checkCmd(cmd);
  const hosts = allowedHosts();
  if (!ports.length) ports = planPorts(plan);
  const put = (name, data) => safeWrite(resolve2(outDir, name), data, root);
  const [bin, ...args] = cmd.split(/\s+/).filter(Boolean);
  const child = spawn(bin, args, { stdio: ["pipe", "pipe", "ignore"] });
  const c = new Client(child);
  const rows = [];
  try {
    await c.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "agentic-qe", version: "1.3.0" } }, timeoutMs);
    c.notify("notifications/initialized");
    const names = ((await c.request("tools/list", {}, timeoutMs))?.tools ?? []).map((t) => t.name);
    const lacking = REQUIRED.filter((t) => !names.includes(t));
    if (lacking.length) throw new Error(`MCP server is missing required tools: ${lacking.join(", ")}`);
    for (const e of plan) {
      const row = { caseId: e.caseId, url: e.url, ok: false };
      const bad = urlError(e.url, hosts, process.env, ports);
      if (bad) {
        row.error = bad;
        rows.push(row);
        continue;
      }
      try {
        const nav = extractResult(await c.request("tools/call", { name: "browser_navigate", arguments: { url: e.url } }, timeoutMs));
        const navBad = finalUrlError(nav.text, hosts, process.env, ports);
        if (navBad) throw new Error(navBad);
        const snap = extractResult(await c.request("tools/call", { name: "browser_snapshot", arguments: {} }, timeoutMs));
        const snapBad = finalUrlError(snap.text, hosts, process.env, ports);
        if (snapBad) throw new Error(snapBad);
        put(`${e.caseId}.snapshot.md`, snap.text);
        row.snapshot = `${e.caseId}.snapshot.md`;
        const shot = extractResult(await c.request("tools/call", { name: "browser_take_screenshot", arguments: {} }, timeoutMs));
        if (!shot.image) throw new Error("screenshot call returned no image content");
        put(`${e.caseId}.png`, shot.image);
        row.screenshot = `${e.caseId}.png`;
        row.ok = true;
      } catch (err) {
        row.error = err.message;
      }
      rows.push(row);
    }
    await c.request("tools/call", { name: "browser_close", arguments: {} }, 5e3).catch(() => {
    });
  } finally {
    child.kill();
    put("mcp-evidence.json", JSON.stringify(rows, null, 2) + "\n");
  }
  return rows;
}
if (isMain(import.meta.url)) {
  const { positionals: [planFile, outDir], values: { port } } = parseArgs({ allowPositionals: true, options: { port: { type: "string", multiple: true } } });
  if (!planFile || !outDir) {
    console.error("usage: node mcp-evidence.ts <plan.json> <out-dir> [--port <n>]...   (BASE_URL set: only its origin; else localhost on --port, default the plan's own localhost ports)");
    process.exit(2);
  }
  try {
    const rows = await captureEvidence(JSON.parse(readFileSync3(planFile, "utf-8")), outDir, void 0, void 0, (port ?? []).map(Number).filter((n) => Number.isInteger(n)));
    for (const r of rows) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.caseId} ${r.url}${r.error ? ` (${r.error})` : ""}`);
    process.exit(rows.every((r) => r.ok) ? 0 : 1);
  } catch (e) {
    console.error(`mcp-evidence: ${e.message}`);
    process.exit(1);
  }
}
export {
  allowedHosts,
  captureEvidence,
  checkCmd,
  extractResult,
  finalUrlError,
  frame,
  pageUrlOf,
  parseLines,
  planPorts,
  urlError,
  validatePlan
};
