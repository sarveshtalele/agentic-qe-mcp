// Bundled from the agentic-qe plugin's skills/authoring-user-stories/scripts/export-cases.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/authoring-user-stories/scripts/export-cases.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { join as join4, resolve as resolve3 } from "node:path";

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
var pluginRoot = (env = process.env) => env.CLAUDE_PLUGIN_ROOT || env.PLUGIN_ROOT || void 0;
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
function localIso(d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

// ../hooks/src/stamp-metadata.ts
import { existsSync as existsSync3, readFileSync as readFileSync3, lstatSync as lstatSync3, realpathSync as realpathSync3 } from "node:fs";
import { join as join3, resolve as resolve2, relative as relative2, basename as basename3, extname, dirname as dirname3 } from "node:path";
import { execFileSync } from "node:child_process";
function clean(v) {
  return String(v).replace(/[\r\n]+/g, " ").replace(/[<>&`'"]/g, "").replace(/-{2,}/g, "-").slice(0, 120);
}
function safeTarget(abs, root) {
  try {
    for (let p = abs; p !== root && p !== dirname3(p); p = dirname3(p)) if (lstatSync3(p).isSymbolicLink()) return false;
    return isInside(realRootOf(root), realpathSync3(abs));
  } catch {
    return false;
  }
}
function metaFor(file, root, env = process.env) {
  let version = "";
  try {
    version = JSON.parse(readFileSync3(join3(pluginRoot(env) ?? "", ".claude-plugin/plugin.json"), "utf-8")).version ?? "";
  } catch {
  }
  let mode = "unknown";
  try {
    mode = String(JSON.parse(readFileSync3(join3(root, ".qe/run.json"), "utf-8")).mode ?? "unknown");
  } catch {
  }
  if (!/^[a-z-]{1,20}$/.test(mode)) mode = "unknown";
  let commit = "none";
  try {
    commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "none";
  } catch {
  }
  const meta = {
    // path inside docs/qe/<app>/ without extension, e.g. 04-design/test_cases (phase folders share file names)
    doc_id: (relative2(root, file).replace(/\\/g, "/").match(/^docs\/qe\/[^/]+\/(.+)$/)?.[1] ?? basename3(file)).replace(/\.[^./]+$/, ""),
    created_at: localIso(),
    created_by: version ? `agentic-qe v${version}` : "agentic-qe",
    mode,
    source_commit: commit
  };
  return Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, clean(v)]));
}
function stampFile(file, root, env = process.env) {
  const abs = resolve2(root, file);
  const rel = relative2(root, abs).replace(/\\/g, "/");
  if (!qeActive(root) || !isInside(root, abs) || !/^(docs\/qe|examples)\//.test(rel) || !existsSync3(abs) || !safeTarget(abs, root)) return false;
  const ext = extname(abs).toLowerCase();
  const text = readFileSync3(abs, "utf-8");
  const meta = metaFor(abs, root, env);
  const lines = Object.entries(meta).map(([k, v]) => `${k}: ${v}`);
  let out = null;
  let sidecarOnly = ext === ".csv";
  if (ext === ".md") {
    if (text.startsWith("---\n")) {
      const end = text.indexOf("\n---", 4);
      if (end > 0 && !/^created_at:/m.test(text.slice(0, end))) out = `---
${lines.join("\n")}
${text.slice(4)}`;
    } else {
      out = `---
${lines.join("\n")}
---

${text}`;
    }
  } else if (ext === ".json") {
    try {
      const obj = JSON.parse(text);
      if (Array.isArray(obj)) sidecarOnly = true;
      else if (obj && typeof obj === "object" && !("_meta" in obj)) out = JSON.stringify({ _meta: meta, ...obj }, null, 2) + "\n";
    } catch {
    }
  } else if (ext === ".html") {
    if (!text.includes("<!-- agentic-qe metadata")) {
      const block = `<!-- agentic-qe metadata
${lines.join("\n")}
-->
`;
      const m = text.match(/^<!doctype html>\s*\n?/i);
      out = m ? m[0] + block + text.slice(m[0].length) : block + text;
    }
  }
  if (sidecarOnly) {
    const sidecar = `${abs}.meta.json`;
    if (lexists(sidecar)) return false;
    try {
      safeWrite(sidecar, JSON.stringify({ _meta: meta, describes: rel.split("/").pop() }, null, 2) + "\n", root);
    } catch {
      return false;
    }
    return true;
  }
  if (out === null) return false;
  try {
    safeWrite(abs, out, root);
  } catch {
    return false;
  }
  return true;
}
if (false) main();

// ../skills/authoring-user-stories/scripts/export-cases.ts
var TYPES = ["Positive", "Negative", "Negative (Boundary)", "Exception"];
var LEVELS = ["Unit", "Integration", "E2E"];
var COLUMNS = ["TC ID", "User Story ID", "Scenario", "Type", "Precondition", "Test Data", "Steps", "Expected Result", "Priority", "Automation Candidate", "Remarks"];
var PRIORITIES = ["P1", "P2", "P3"];
var STORY_FIELDS = ["id", "role", "action", "benefit", "acceptance", "priority"];
var CASE_FIELDS = ["tc_id", "story_id", "scenario", "type", "precondition", "test_data", "steps", "expected", "priority", "automation", "remarks"];
var OPTIONAL = /* @__PURE__ */ new Set(["remarks", "precondition", "test_data"]);
var missing = (v) => v === void 0 || v === null || (typeof v === "string" ? v.trim() === "" : Array.isArray(v) && v.length === 0);
function validateCases(data) {
  const errors = [];
  if (!data || missing(data.app)) errors.push("missing required field: app");
  if (!Array.isArray(data?.stories) || !data.stories.length) errors.push("stories must be a non-empty array");
  if (!Array.isArray(data?.cases) || !data.cases.length) errors.push("cases must be a non-empty array");
  if (errors.length) return errors;
  const ids = /* @__PURE__ */ new Set();
  data.stories.forEach((s, i) => {
    for (const f of STORY_FIELDS) if (missing(s[f])) errors.push(`story[${i}] (${s.id ?? "?"}): missing required field '${f}'`);
    if (s.priority && !PRIORITIES.includes(s.priority)) errors.push(`story ${s.id}: priority '${s.priority}' must be P1, P2 or P3`);
    ids.add(s.id);
  });
  data.cases.forEach((c, i) => {
    for (const f of CASE_FIELDS) if (!OPTIONAL.has(f) && missing(c[f])) errors.push(`case[${i}] (${c.tc_id ?? "?"}): missing required field '${f}'`);
    if (c.type && !TYPES.includes(c.type)) errors.push(`case ${c.tc_id}: type '${c.type}' must be one of ${TYPES.join(", ")}`);
    if (c.level !== void 0 && !LEVELS.includes(c.level)) errors.push(`case ${c.tc_id}: level '${c.level}' must be one of ${LEVELS.join(", ")}`);
    if (c.priority && !PRIORITIES.includes(c.priority)) errors.push(`case ${c.tc_id}: priority '${c.priority}' must be P1, P2 or P3`);
    if (c.story_id && !ids.has(c.story_id)) errors.push(`case ${c.tc_id}: story_id '${c.story_id}' does not match any story`);
  });
  for (const s of data.stories) {
    const t = data.cases.filter((c) => c.story_id === s.id).map((c) => c.type);
    const pos = t.filter((x) => x === "Positive").length;
    const neg = t.filter((x) => x.startsWith("Negative")).length;
    const exc = t.filter((x) => x === "Exception").length;
    if (pos < 1) errors.push(`story ${s.id}: needs at least 1 Positive case (has ${pos})`);
    if (neg < 2) errors.push(`story ${s.id}: needs at least 2 Negative cases (has ${neg})`);
    if (exc < 1) errors.push(`story ${s.id}: needs at least 1 Exception case (has ${exc})`);
  }
  return errors;
}
function levelCoverage(cases) {
  const counts = Object.fromEntries(LEVELS.map((l) => [l, cases.filter((c) => c.level === l).length]));
  return { counts, missing: LEVELS.filter((l) => !counts[l]) };
}
var defuse = (v) => /^ *[=+\-@\t\r]/.test(v) ? `'${v}` : v;
function csvField(raw) {
  const v = defuse(raw);
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
var csvRow = (fields) => fields.map(csvField).join(",");
function jiraPriority(p) {
  return { P1: "High", P2: "Medium", P3: "Low" }[p] ?? "Medium";
}
var mdHtml = (v) => v.replace(/</g, "&lt;").replace(/>/g, "&gt;");
var mdCell = (v) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
var stepsText = (steps) => steps.map((s, i) => `${i + 1}. ${s}`);
function renderStoriesMd(d) {
  const out = [`# User Stories: ${d.app}`, ""];
  for (const s of d.stories) {
    out.push(`**${s.id}**: As a ${s.role}, I want to ${s.action} so that ${s.benefit}.`, "", `Priority: ${s.priority}`, "", "Acceptance criteria:");
    s.acceptance.forEach((a, i) => out.push(`${i + 1}. ${a}`));
    out.push("");
  }
  out.push("## Test Cases", "", `| ${COLUMNS.join(" | ")} |`, `| ${COLUMNS.map(() => ":---").join(" | ")} |`);
  for (const c of d.cases) {
    const plain = [c.tc_id, c.story_id, c.scenario, c.type, c.precondition, c.test_data];
    const cells = [...plain.map((x) => mdHtml(x ?? "")), stepsText(c.steps).map(mdHtml).join("<br>"), ...[c.expected, c.priority, c.automation, c.remarks].map((x) => mdHtml(x ?? ""))];
    out.push(`| ${cells.map(mdCell).join(" | ")} |`);
  }
  return out.join("\n") + "\n";
}
function renderCasesCsv(d) {
  const rows = [COLUMNS, ...d.cases.map((c) => [c.tc_id, c.story_id, c.scenario, c.type, c.precondition, c.test_data, stepsText(c.steps).join("\n"), c.expected, c.priority, c.automation, c.remarks ?? ""])];
  return rows.map(csvRow).join("\r\n") + "\r\n";
}
function renderJiraCsv(d) {
  const rows = [["Summary", "Issue Type", "Description", "Priority", "Labels", "Parent/Story ID"]];
  for (const s of d.stories) {
    rows.push([`${s.id}: As a ${s.role}, I want to ${s.action} so that ${s.benefit}`, "Story", s.acceptance.map((a, i) => `${i + 1}. ${a}`).join("\n"), jiraPriority(s.priority), "agentic-qe", ""]);
  }
  for (const c of d.cases) {
    const desc = [`Type: ${c.type}`, `Precondition: ${c.precondition ?? ""}`, `Test data: ${c.test_data ?? ""}`, "Steps:", ...stepsText(c.steps), `Expected: ${c.expected}`, `Automation: ${c.automation}`].join("\n");
    rows.push([`${c.tc_id}: ${c.scenario}`, "Test", desc, jiraPriority(c.priority), "agentic-qe", c.story_id]);
  }
  return rows.map(csvRow).join("\r\n") + "\r\n";
}
function exportCases(data, outDir, root = projectRoot({})) {
  const errors = validateCases(data);
  if (errors.length) throw new Error(errors.join("\n"));
  const files = [
    ["user_stories.md", renderStoriesMd(data)],
    ["test_cases.csv", renderCasesCsv(data)],
    ["jira_import.csv", renderJiraCsv(data)]
  ];
  return files.map(([name, text]) => {
    const p = resolve3(join4(outDir, name));
    safeWrite(p, text, root);
    stampFile(p, root);
    return p;
  });
}
if (isMain(import.meta.url)) {
  const [input, outDir] = process.argv.slice(2);
  if (!input || !outDir) {
    console.error("usage: node export-cases.ts <cases.json> <out-dir>");
    process.exit(2);
  }
  try {
    for (const p of exportCases(JSON.parse(readFileSync4(input, "utf-8")), outDir)) console.log(`wrote ${p}`);
  } catch (e) {
    console.error(`export-cases: validation failed
${e.message}`);
    process.exit(1);
  }
}
export {
  COLUMNS,
  LEVELS,
  TYPES,
  csvField,
  csvRow,
  defuse,
  exportCases,
  jiraPriority,
  levelCoverage,
  renderCasesCsv,
  renderJiraCsv,
  renderStoriesMd,
  validateCases
};
