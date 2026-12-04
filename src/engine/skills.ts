// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Skills as data. A skill is a folder: SKILL.md (instructions), scripts/*.mjs (run by the server), references/ and an
// optional skill.json naming the actions the skill uses and which of its scripts only read. Adding a skill means adding
// a folder; nothing in the server changes. Skills load from the package's skills/ and, only when the person sets
// AGENTIC_QE_MCP_EXTRA_DIR, from <extra>/skills/ as well (a skill there with the same name replaces the package's).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { fail, inside } from "./workspace.ts";
import { actions } from "./actions.ts";

/** The package folder holding skills/: two levels up from build/engine/, one up from the .mcpb's single-file server/. */
export const PACKAGE_DIR = (() => {
  const here = dirname(fileURLToPath(import.meta.url));
  return [resolve(here, "..", ".."), resolve(here, "..")].find((d) => existsSync(join(d, "skills"))) ?? resolve(here, "..", "..");
})();

/** Folders the server loads skills, agents, hooks and workflows from: the package, then the person's extra folder. */
export function contentDirs(env = process.env): string[] {
  const extra = env.AGENTIC_QE_MCP_EXTRA_DIR;
  return extra && existsSync(extra) ? [PACKAGE_DIR, resolve(extra)] : [PACKAGE_DIR];
}

export type Skill = {
  name: string;
  dir: string;
  description: string;
  /** command: a lifecycle step with actions (qe-plan ...); capability: know-how and scripts (planning-tests ...) */
  kind: "command" | "capability";
  actions: string[];
  scripts: string[];
  readOnlyScripts: string[];
  source: "package" | "extra";
};

const front = (md: string, key: string) => new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, "m").exec(/^---\n([\s\S]*?)\n---/.exec(md)?.[1] ?? "")?.[1] ?? "";
export const skillBody = (s: Skill) => readFileSync(join(s.dir, "SKILL.md"), "utf-8").replace(/^---\n[\s\S]*?\n---\n/, "");

export function loadSkills(dirs = contentDirs()): Map<string, Skill> {
  const out = new Map<string, Skill>();
  dirs.forEach((base, i) => {
    const folder = join(base, "skills");
    if (!existsSync(folder)) return;
    for (const name of readdirSync(folder).sort()) {
      const dir = join(folder, name);
      if (!statSync(dir).isDirectory() || !existsSync(join(dir, "SKILL.md"))) continue;
      const md = readFileSync(join(dir, "SKILL.md"), "utf-8");
      let meta: { actions?: string[]; readOnlyScripts?: string[] } = {};
      if (existsSync(join(dir, "skill.json"))) {
        try { meta = JSON.parse(readFileSync(join(dir, "skill.json"), "utf-8")); } catch (e) { throw new Error(`skills/${name}/skill.json is not valid JSON: ${(e as Error).message}`); }
      }
      const unknown = (meta.actions ?? []).filter((a) => !actions.has(a));
      if (unknown.length) throw new Error(`skills/${name}/skill.json names unknown actions: ${unknown.join(", ")}`);
      const scripts = existsSync(join(dir, "scripts")) ? readdirSync(join(dir, "scripts")).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).sort() : [];
      out.set(name, {
        name, dir, description: front(md, "description"), kind: meta.actions?.length ? "command" : "capability",
        actions: meta.actions ?? [], scripts, readOnlyScripts: (meta.readOnlyScripts ?? []).filter((s) => scripts.includes(s)), source: i === 0 ? "package" : "extra"
      });
    }
  });
  return out;
}

export function requireSkill(skills: Map<string, Skill>, name: string): Skill {
  const s = skills.get(name);
  if (!s) fail(`no skill named "${name}"; skill_list shows them`);
  return s!;
}

/** Arguments that look like paths must stay inside the repository; "." is the repository itself. */
export function checkScriptArgs(root: string, args: string[]): void {
  for (const a of args) {
    if (a.startsWith("-") || a === ".") continue;
    if (/[\\/]/.test(a) || a === "..") inside(root, a);
  }
}

export const SCRIPT_LIMITS = { timeoutSec: 120, outputBytes: 5 * 1024 * 1024 };

export type ScriptRun = { script: string; args: string[]; code: number | null; timedOut: boolean; stdout: string; stderr: string; json?: unknown };

/** Runs skills/<skill>/scripts/<name>.mjs with this Node, without a shell, in the repository, with a timeout. */
export function runScript(root: string, skill: Skill, name: string, args: string[], timeoutSec = SCRIPT_LIMITS.timeoutSec): Promise<ScriptRun> {
  if (!skill.scripts.includes(name)) fail(`skill ${skill.name} has no script ${name}; it has: ${skill.scripts.join(", ") || "none"}`);
  checkScriptArgs(root, args);
  const file = join(skill.dir, "scripts", `${name}.mjs`);
  return new Promise((done) => {
    const child = spawn(process.execPath, [file, ...args], { cwd: root, shell: false, windowsHide: true, env: { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", QE_ROOT: root } });
    let stdout = "", stderr = "", timedOut = false;
    const cap = (s: string, d: Buffer) => (s.length < SCRIPT_LIMITS.outputBytes ? s + d.toString("utf-8") : s);
    child.stdout.on("data", (d) => { stdout = cap(stdout, d); });
    child.stderr.on("data", (d) => { stderr = cap(stderr, d); });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutSec * 1000);
    child.on("close", (code) => {
      clearTimeout(timer);
      let json: unknown;
      try { json = JSON.parse(stdout); } catch { /* not JSON */ }
      done({ script: name, args, code, timedOut, stdout: stdout.slice(0, SCRIPT_LIMITS.outputBytes), stderr: stderr.slice(0, 64 * 1024), json });
    });
    child.on("error", (e) => { clearTimeout(timer); done({ script: name, args, code: null, timedOut, stdout, stderr: String(e.message), json: undefined }); });
  });
}
