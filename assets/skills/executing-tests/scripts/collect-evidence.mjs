// Bundled from the agentic-qe plugin's skills/executing-tests/scripts/collect-evidence.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/executing-tests/scripts/collect-evidence.ts
import { readFileSync as readFileSync3, realpathSync as realpathSync3, statSync as statSync3 } from "node:fs";
import { join as join3, resolve as resolve2 } from "node:path";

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

// ../skills/executing-tests/scripts/parse-junit.ts
var MAX_BYTES = 5 * 1024 * 1024;
var caseIdOf = (s) => s.match(/tc[_-]?([a-z][a-z0-9]*?)[_-]?(\d{3,})/i)?.slice(1, 3).map((x, i) => i ? x : x.toUpperCase()).join("-").replace(/^/, "TC-") ?? null;
if (process.argv[1] && false) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node parse-junit.ts <junit.xml>");
    process.exit(2);
  }
  console.log(JSON.stringify(parseJUnitXml(readFileSync(file, "utf-8")), null, 2));
}

// ../skills/executing-tests/scripts/collect-evidence.ts
var MAX_IMAGE = 5 * 1024 * 1024;
var kind = (b) => b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 ? "png" : b[0] === 255 && b[1] === 216 && b[2] === 255 ? "jpg" : null;
var slug = (s) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "shot";
function screenshotsOf(report, root) {
  const out = [];
  const walk = (suite, titles) => {
    for (const s of suite?.suites ?? []) walk(s, [...titles, String(s.title ?? "")]);
    for (const spec of suite?.specs ?? []) {
      const caseId = caseIdOf([...titles, spec.title ?? ""].join(" ")) ?? caseIdOf(String(spec.file ?? ""));
      for (const t of spec.tests ?? []) for (const r of t.results ?? []) for (const a of r.attachments ?? []) {
        if (!/^image\/(png|jpe?g)$/.test(String(a.contentType))) continue;
        let data = null;
        if (typeof a.body === "string") data = Buffer.from(a.body, "base64");
        else if (typeof a.path === "string") {
          const p = resolve2(root, a.path);
          try {
            const r2 = realpathSync3(p);
            if (isInside(realpathSync3(root), r2) && statSync3(r2).size <= MAX_IMAGE) data = readFileSync3(r2);
          } catch {
          }
        }
        if (data && data.length <= MAX_IMAGE && kind(data)) out.push({ caseId: caseIdOf(String(a.name ?? "")) ?? caseId ?? "UNMAPPED", name: String(a.name ?? "screenshot"), data, status: String(r.status ?? "") });
      }
    }
  };
  walk(report, []);
  return out;
}
function collectEvidence(reportFile, outDir, root) {
  const report = JSON.parse(readFileSync3(resolve2(root, reportFile), "utf-8"));
  const seen = /* @__PURE__ */ new Map();
  return screenshotsOf(report, root).map((s) => {
    const base = `${s.caseId}-${slug(s.name.replace(s.caseId, ""))}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const file = join3(outDir, `${base}${n > 1 ? `-${n}` : ""}.${kind(s.data)}`);
    safeWrite(file, s.data, root);
    return { caseId: s.caseId, name: s.name, file, status: s.status };
  });
}
if (isMain(import.meta.url)) {
  const [report, out] = process.argv.slice(2);
  if (!report || !out || !/^(docs\/qe|qe-output)\/[A-Za-z0-9._-]+\/06-execution\/evidence(\/|$)/.test(out)) {
    console.error("usage: node collect-evidence.ts <playwright.json> docs/qe/<app>/06-execution/evidence/e2e (or qe-output/<app>/...)");
    process.exit(2);
  }
  const root = projectRoot({});
  const shots = collectEvidence(report, out, root);
  for (const s of shots) console.log(`${s.caseId}	${s.status}	${s.file}`);
  console.log(`${shots.length} screenshot(s) written to ${out}`);
}
export {
  MAX_IMAGE,
  collectEvidence,
  screenshotsOf
};
