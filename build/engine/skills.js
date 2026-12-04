// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0.
// Skills as data. A skill is a folder: SKILL.md (instructions), scripts/*.mjs (run by the server), references/ and an
// optional skill.json naming the actions the skill uses and which of its scripts only read. Adding a skill means adding
// a folder; nothing in the server changes. Skills load from the package's skills/ and, only when the person sets
// AGENTIC_QE_MCP_EXTRA_DIR, from <extra>/skills/ as well (a skill there with the same name replaces the package's).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { fail, inside } from "./workspace.js";
import { actions } from "./actions.js";
/** The package folder holding skills/: two levels up from build/engine/, one up from the .mcpb's single-file server/. */
export const PACKAGE_DIR = (() => {
    const here = dirname(fileURLToPath(import.meta.url));
    return [resolve(here, "..", ".."), resolve(here, "..")].find((d) => existsSync(join(d, "skills"))) ?? resolve(here, "..", "..");
})();
/** Folders the server loads skills, agents, hooks and workflows from: the package, then the person's extra folder. */
export function contentDirs(env = process.env) {
    const extra = env.AGENTIC_QE_MCP_EXTRA_DIR;
    return extra && existsSync(extra) ? [PACKAGE_DIR, resolve(extra)] : [PACKAGE_DIR];
}
const front = (md, key) => new RegExp(`^${key}:\\s*"?(.+?)"?\\s*$`, "m").exec(/^---\n([\s\S]*?)\n---/.exec(md)?.[1] ?? "")?.[1] ?? "";
export const skillBody = (s) => readFileSync(join(s.dir, "SKILL.md"), "utf-8").replace(/^---\n[\s\S]*?\n---\n/, "");
export function loadSkills(dirs = contentDirs()) {
    const out = new Map();
    dirs.forEach((base, i) => {
        const folder = join(base, "skills");
        if (!existsSync(folder))
            return;
        for (const name of readdirSync(folder).sort()) {
            const dir = join(folder, name);
            if (!statSync(dir).isDirectory() || !existsSync(join(dir, "SKILL.md")))
                continue;
            const md = readFileSync(join(dir, "SKILL.md"), "utf-8");
            let meta = {};
            if (existsSync(join(dir, "skill.json"))) {
                try {
                    meta = JSON.parse(readFileSync(join(dir, "skill.json"), "utf-8"));
                }
                catch (e) {
                    throw new Error(`skills/${name}/skill.json is not valid JSON: ${e.message}`);
                }
            }
            const unknown = (meta.actions ?? []).filter((a) => !actions.has(a));
            if (unknown.length)
                throw new Error(`skills/${name}/skill.json names unknown actions: ${unknown.join(", ")}`);
            const scripts = existsSync(join(dir, "scripts")) ? readdirSync(join(dir, "scripts")).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).sort() : [];
            out.set(name, {
                name, dir, description: front(md, "description"), kind: meta.actions?.length ? "command" : "capability",
                actions: meta.actions ?? [], scripts, readOnlyScripts: (meta.readOnlyScripts ?? []).filter((s) => scripts.includes(s)), source: i === 0 ? "package" : "extra"
            });
        }
    });
    return out;
}
export function requireSkill(skills, name) {
    const s = skills.get(name);
    if (!s)
        fail(`no skill named "${name}"; skill_list shows them`);
    return s;
}
/** Arguments that look like paths must stay inside the repository; "." is the repository itself. */
export function checkScriptArgs(root, args) {
    for (const a of args) {
        if (a.startsWith("-") || a === ".")
            continue;
        if (/[\\/]/.test(a) || a === "..")
            inside(root, a);
    }
}
export const SCRIPT_LIMITS = { timeoutSec: 120, outputBytes: 5 * 1024 * 1024 };
/** Runs skills/<skill>/scripts/<name>.mjs with this Node, without a shell, in the repository, with a timeout. */
export function runScript(root, skill, name, args, timeoutSec = SCRIPT_LIMITS.timeoutSec) {
    if (!skill.scripts.includes(name))
        fail(`skill ${skill.name} has no script ${name}; it has: ${skill.scripts.join(", ") || "none"}`);
    checkScriptArgs(root, args);
    const file = join(skill.dir, "scripts", `${name}.mjs`);
    return new Promise((done) => {
        const child = spawn(process.execPath, [file, ...args], { cwd: root, shell: false, windowsHide: true, env: { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", QE_ROOT: root } });
        let stdout = "", stderr = "", timedOut = false;
        const cap = (s, d) => (s.length < SCRIPT_LIMITS.outputBytes ? s + d.toString("utf-8") : s);
        child.stdout.on("data", (d) => { stdout = cap(stdout, d); });
        child.stderr.on("data", (d) => { stderr = cap(stderr, d); });
        const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutSec * 1000);
        child.on("close", (code) => {
            clearTimeout(timer);
            let json;
            try {
                json = JSON.parse(stdout);
            }
            catch { /* not JSON */ }
            done({ script: name, args, code, timedOut, stdout: stdout.slice(0, SCRIPT_LIMITS.outputBytes), stderr: stderr.slice(0, 64 * 1024), json });
        });
        child.on("error", (e) => { clearTimeout(timer); done({ script: name, args, code: null, timedOut, stdout, stderr: String(e.message), json: undefined }); });
    });
}
