// Created 2026-12-03 21:53 IST by agentic-qe-mcp 0.1.0.
// The target repository, the qe-output/<app>/ folder, and the one way every document is written: JSON and Markdown
// side by side, each with a metadata header, inside the root, secret-free (SPEC-010..014).
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { isInside } from "../vendor/util.ts";
import { PHASES } from "../vendor/layout.ts";
import { toMarkdown } from "./markdown.ts";

export const VERSION = "0.2.0"; // keep in step with package.json (test/lifecycle.test.mjs checks)
export const OUT = "qe-output";
export const APP_RE = /^[A-Za-z0-9._-]{1,64}$/;

/** A rule the caller broke: the tool turns it into an isError result with the reasons (SPEC-004). */
export class RuleError extends Error {
  constructor(public reasons: string[]) { super(reasons.join("; ")); }
}
export const fail = (...reasons: string[]): never => { throw new RuleError(reasons); };

/** SPEC-010: root argument, else QE_ROOT, else CLAUDE_PROJECT_DIR, else the working directory. */
export function resolveRoot(arg?: string, env = process.env): string {
  const r = resolve(arg || env.QE_ROOT || env.CLAUDE_PROJECT_DIR || process.cwd());
  if (!existsSync(r) || !statSync(r).isDirectory()) fail(`root ${r} is not a folder`);
  return realpathSync(r);
}

export function checkApp(app: string): string {
  if (!APP_RE.test(app)) fail(`app name "${app}" must match ${APP_RE}`);
  return app;
}

/** SPEC-011: an absolute path inside root, refusing `..` and symlinks anywhere from root down to the target. */
export function inside(root: string, rel: string): string {
  const abs = resolve(root, rel);
  if (!isInside(root, abs) || abs === root) fail(`${rel} is outside ${root}`);
  for (let p = abs; p !== root && p !== dirname(p); p = dirname(p)) {
    if (existsSync(p) && lstatSync(p).isSymbolicLink()) fail(`${rel} goes through a symlink (${relative(root, p)})`);
  }
  // the deepest existing ancestor must really be inside root (a renamed root or bind mount)
  let probe = abs;
  while (!existsSync(probe)) probe = dirname(probe);
  if (!isInside(root, realpathSync(probe))) fail(`${rel} resolves outside ${root}`);
  return abs;
}

/** Writes through a temp file and a rename, so a reader never sees half a file. */
export function writeFile(root: string, rel: string, data: string): string {
  const abs = inside(root, rel);
  mkdirSync(dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, data, { flag: "wx" });
  renameSync(tmp, abs);
  return abs;
}

/**
 * SPEC-014: the plugin's SECRETS list (hooks/src/hook-common.ts) plus bearer tokens. The plugin's model API key
 * pattern is left out: the plugin's own write guard refuses any file that contains it, this one included.
 */
export const SECRETS: [string, RegExp][] = [
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["GitHub token", /(ghp_|gho_|github_pat_)[A-Za-z0-9_]{10,}/],
  ["Slack token", /xox[baprs]-/],
  ["hard-coded credential", /(api[_-]?key|secret|password)\s*[:=]\s*['"][^'"]{8,}/i],
  ["bearer token", /bearer\s+[A-Za-z0-9._~+\/=-]{24,}/i]
];
export const findSecret = (text: string): string | null => SECRETS.find(([, re]) => re.test(text))?.[0] ?? null;

export function sourceCommit(root: string): string {
  try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim() || "none"; }
  catch { return "none"; }
}

export function localIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset(), s = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${s}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

/** Path of the app's output folder, relative to root. */
export const appRel = (app: string) => `${OUT}/${app}`;
/** Folder of a phase (layout.ts PHASES ids, or "app" for the app folder itself), relative to root. */
export function phaseRel(app: string, phase: string): string {
  if (phase === "app") return appRel(app);
  const p = PHASES.find((x) => x.id === phase);
  if (!p) throw new Error(`unknown phase ${phase}`);
  return `${appRel(app)}/${p.dir}`;
}

export interface Ctx { root: string; app: string; mode: string }
export interface Meta { doc_id: string; created_at: string; created_by: string; mode: string; source_commit: string; app: string; phase: string }

/**
 * SPEC-012: writes <name>.json ({_meta, ...body}) and <name>.md (a comment header, then the rendering) and returns both
 * paths relative to root. `md` overrides the generic rendering.
 */
export function writeDoc(ctx: Ctx, phase: string, name: string, body: Record<string, unknown>, md?: string): { json: string; md: string } {
  const secret = findSecret(JSON.stringify(body));
  if (secret) fail(`refused: the ${phase}/${name} document contains a ${secret}; mask it and save again`);
  const meta: Meta = { doc_id: `${ctx.app}-${phase}-${name}`, created_at: localIso(), created_by: `agentic-qe-mcp ${VERSION}`, mode: ctx.mode, source_commit: sourceCommit(ctx.root), app: ctx.app, phase };
  const base = `${phaseRel(ctx.app, phase)}/${name}`;
  writeFile(ctx.root, `${base}.json`, JSON.stringify({ _meta: meta, ...body }, null, 2) + "\n");
  const header = `<!--\n${Object.entries(meta).map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n-->\n`;
  writeFile(ctx.root, `${base}.md`, header + (md ?? toMarkdown(`${name.replace(/_/g, " ")}: ${ctx.app}`, body)));
  return { json: `${base}.json`, md: `${base}.md` };
}

/** A saved document's body (without _meta), or null. */
export function readDoc(root: string, app: string, phase: string, name: string): any {
  const f = join(root, phaseRel(app, phase), `${name}.json`);
  try {
    if (!existsSync(f) || statSync(f).size > 5 * 1024 * 1024) return null;
    const { _meta, ...body } = JSON.parse(readFileSync(f, "utf-8"));
    return body;
  } catch { return null; }
}

/** Relative path with forward slashes. */
export const relOf = (root: string, abs: string) => relative(root, abs).split(sep).join("/");
