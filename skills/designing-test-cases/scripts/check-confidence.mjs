// Bundled from the agentic-qe plugin's skills/designing-test-cases/scripts/check-confidence.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/designing-test-cases/scripts/check-confidence.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { resolve as resolve3 } from "node:path";
import { parseArgs } from "node:util";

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
function localIso(d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

// ../hooks/src/confidence.ts
import { existsSync as existsSync3, readFileSync as readFileSync3, statSync as statSync3 } from "node:fs";
import { join as join3, resolve as resolve2 } from "node:path";
var RUBRIC = {
  design: { source_proven: 30, correct_target: 25, expected_derivable: 25, fixture_validity: 20 },
  code: { compilable: 30, assertion_integrity: 30, import_safety: 20, traceability_present: 20 }
};
var THRESHOLD = 70;
var ASSERTION_FLOOR = 20;
var verdictFor = (total) => total === 100 ? "APPROVED" : total >= THRESHOLD ? "REVISE" : "REJECT";
var RANK = { APPROVED: 0, REVISE: 1, REJECT: 2 };
var worst = (a, b) => RANK[a] >= RANK[b] ? a : b;
function parseCite(s) {
  const m = /^([^:\s][^:]*):(\d+)(?:-\d+)?$/.exec(String(s ?? "").trim());
  return m ? { file: m[1], line: Number(m[2]) } : null;
}
var lineCount = /* @__PURE__ */ new Map();
function citeExists(source, file, line) {
  const abs = resolve2(source, file);
  if (!isInside(resolve2(source), abs)) return false;
  try {
    const st = statSync3(abs);
    if (!st.isFile() || st.size > 5 * 1024 * 1024) return false;
    if (line === void 0) return true;
    const key = `${abs}:${st.mtimeMs}:${st.size}`;
    let n = lineCount.get(key);
    if (n === void 0) {
      n = readFileSync3(abs, "utf-8").split("\n").length;
      lineCount.set(key, n);
    }
    return line >= 1 && line <= n;
  } catch {
    return false;
  }
}
function checkItem(item, kind, source, strict = true) {
  const rubric = RUBRIC[kind], problems = [];
  const scores = item?.scores && typeof item.scores === "object" ? item.scores : {};
  let sum = 0;
  for (const [dim, max] of Object.entries(rubric)) {
    const v = scores[dim];
    if (!Number.isInteger(v) || v < 0 || v > max) problems.push(`${dim} must be a whole number from 0 to ${max} (got ${v ?? "nothing"})`);
    else sum += v;
  }
  for (const dim of Object.keys(scores)) if (!(dim in rubric)) problems.push(`unknown dimension ${dim}`);
  if (item.total !== sum) problems.push(`total ${item.total} does not equal the sum of the scores (${sum})`);
  const computed = verdictFor(sum);
  if (item.verdict !== computed) problems.push(`verdict ${item.verdict} does not follow the rule for ${sum} (${computed})`);
  const flaws = Array.isArray(item.flaws) ? item.flaws.filter((f) => f && typeof f === "object") : [];
  if (computed !== "APPROVED" && !flaws.length) problems.push("a score below 100 must name each flaw with its evidence and fix");
  for (const f of flaws) if (!parseCite(f?.evidence) || !String(f?.fix ?? "").trim()) problems.push(`flaw "${f?.dimension ?? "?"}" needs evidence as path:line and a fix`);
  if (kind === "design" && !item.component?.file) problems.push("the component under test (file, line, symbol) is missing");
  if (kind === "code" && !item.file) problems.push("the test file is missing");
  let evidence = "not-checked";
  const missing = [];
  if (source) {
    const cites = [];
    if (item.component?.file) cites.push({ file: item.component.file, line: Number.isInteger(item.component.line) ? item.component.line : void 0 });
    if (kind === "code" && item.file) cites.push({ file: item.file });
    for (const f of flaws) {
      const c = parseCite(f?.evidence);
      if (c) cites.push(c);
    }
    for (const c of cites) if (!citeExists(source, c.file, c.line)) missing.push(c.line ? `${c.file}:${c.line}` : c.file);
    evidence = missing.length ? strict ? "missing" : "not-checked" : "verified";
    if (missing.length && strict) problems.push(`cited evidence not found in the repository: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` (+${missing.length - 3})` : ""}`);
  }
  const effective = evidence === "missing" ? "REJECT" : worst(computed, problems.some((p) => /component|test file/.test(p)) ? "REJECT" : computed);
  const assertion = kind === "code" ? scores.assertion_integrity : void 0;
  const lowReason = effective === "REJECT" ? "verdict REJECT" : problems.length ? `the review record is invalid: ${problems[0]}` : sum < THRESHOLD ? `total ${sum} is under ${THRESHOLD}` : assertion !== void 0 && Number.isInteger(assertion) && assertion < ASSERTION_FLOOR ? `assertion integrity ${assertion}/30 is under ${ASSERTION_FLOOR}: the test may pass without proving the behaviour` : void 0;
  return { ...item, flaws, problems, evidence, effective, low: !!lowReason, ...lowReason ? { lowReason } : {} };
}
function checkDoc(doc, kind, source, strict = true) {
  const raw = doc && typeof doc === "object" && Array.isArray(doc.items) ? doc.items : [];
  const items = raw.filter((x) => x && typeof x.tc_id === "string").map((x) => checkItem(x, kind, source, strict));
  const n = (v) => items.filter((i) => i.effective === v).length;
  const ev = { verified: 0, "not-checked": 0, missing: 0 };
  for (const i of items) ev[i.evidence]++;
  return {
    items,
    summary: { kind, count: items.length, approved: n("APPROVED"), revise: n("REVISE"), reject: n("REJECT"), average: items.length ? Math.round(items.reduce((a, i) => a + (Number(i.total) || 0), 0) / items.length) : 0, low: items.filter((i) => i.low).length, problems: items.filter((i) => i.problems.length).length, evidence: ev }
  };
}

// ../skills/designing-test-cases/scripts/check-confidence.ts
if (isMain(import.meta.url)) {
  const { values: v, positionals: [file] } = parseArgs({ allowPositionals: true, options: { kind: { type: "string" }, source: { type: "string" }, stamp: { type: "string" } } });
  if (!file || v.kind !== "design" && v.kind !== "code") {
    console.error("usage: node check-confidence.ts <confidence.json> --kind design|code [--source <repo>] [--stamp <label>]");
    process.exit(2);
  }
  const root = projectRoot({}), source = resolve3(v.source ?? root), path = resolve3(root, file);
  const doc = JSON.parse(readFileSync4(path, "utf-8"));
  const { items, summary } = checkDoc(doc, v.kind, source, true);
  for (const i of items) {
    console.log(`${i.tc_id}	${i.total}	${i.effective}	${i.evidence}`);
    for (const p of i.problems) console.log(`  problem: ${p}`);
  }
  console.log(`${summary.count} cases: ${summary.approved} APPROVED, ${summary.revise} REVISE, ${summary.reject} REJECT; average ${summary.average}; ${summary.low} low confidence; ${summary.problems} with problems`);
  if (v.stamp && !summary.problems) safeWrite(path, JSON.stringify({ ...doc, evidence_checked: `${summary.evidence.verified} of ${summary.count} verified against ${v.stamp} on ${localIso().slice(0, 10)}` }, null, 2) + "\n", root);
  process.exit(summary.problems ? 1 : 0);
}
