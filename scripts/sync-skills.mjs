// Copies the 11 agent skills from the agentic-qe plugin into assets/skills/ and bundles each skill's scripts into one
// standalone JavaScript file (scripts/<name>.mjs) that runs with plain `node` on macOS, Linux and Windows: no
// TypeScript, no plugin checkout, no install. SKILL.md is rewritten for the MCP server: qe-output/<app>/ instead of
// docs/qe/<app>/, .mjs instead of .ts, and the MCP tools in place of the plugin's slash commands. The run-layout
// scripts the server replaces (check-gate: qe_gate_check; the dashboard library: qe_dashboard) are not bundled.
// Run it where the plugin repository is checked out: PLUGIN_DIR=<plugin> node scripts/sync-skills.mjs (default: ..).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const PLUGIN = resolve(process.env.PLUGIN_DIR ?? join(HERE, ".."));
const OUT = join(HERE, "assets", "skills");
const SKILLS = ["analyzing-repositories", "authoring-user-stories", "building-qe-dashboard", "designing-test-cases", "executing-tests", "extracting-requirements", "generating-test-code", "generating-test-data", "healing-tests", "planning-tests", "tracing-coverage"];
/** Scripts the MCP server does itself: not bundled; SKILL.md points to the tool. */
const REPLACED = { "check-gate": "qe_gate_check", "build-trace-report": "qe_dashboard", "gate-report-md": "qe_gate_approve", html: "qe_dashboard" };
/** The plugin's slash commands and the MCP tool that does the same. */
const COMMANDS = { "qe-start": "qe_start", "qe-discover": "qe_discover", "qe-stories": "qe_stories_save", "qe-requirements": "qe_requirements_save", "qe-plan": "qe_plan_save", "qe-design": "qe_design_save", "qe-data": "qe_data_save", "qe-generate": "qe_tests_save", "qe-execute": "qe_tests_execute", "qe-heal": "qe_heal_save", "qe-trace": "qe_trace", "qe-sign": "qe_sign", "qe-sync": "qe_sync", "qe-doctor": "qe_doctor", "qe-panel": "qe_dashboard" };

if (!existsSync(join(PLUGIN, "skills", SKILLS[0], "SKILL.md"))) { console.error(`plugin not found at ${PLUGIN}: set PLUGIN_DIR`); process.exit(2); }
const { build } = await import("esbuild");

function mcpText(text, bundled) {
  let t = text.replace(/docs\/qe\//g, "qe-output/");
  for (const [name, tool] of Object.entries(REPLACED)) {
    t = t.replace(new RegExp(`\\s*Bash\\(node \\$\\{CLAUDE_SKILL_DIR\\}/scripts/${name}\\.ts \\*\\)`, "g"), "")
      .replace(new RegExp("`node \"\\$\\{CLAUDE_SKILL_DIR\\}/scripts/" + name + "\\.ts\"[^`]*`", "g"), `the \`${tool}\` tool`)
      .replace(new RegExp("`scripts/" + name + "\\.ts`", "g"), `\`${name}\` (built into the server; see the \`${tool}\` tool)`);
  }
  for (const name of bundled) t = t.replace(new RegExp(`scripts/${name}\\.ts`, "g"), `scripts/${name}.mjs`);
  t = t.replace(/\/agentic-qe:(qe-[a-z]+)(?: --serve(?: --link)?)?/g, (m, c) => (COMMANDS[c] ? `the ${COMMANDS[c]} tool` : m));
  return t;
}

rmSync(OUT, { recursive: true, force: true });
let count = 0;
for (const skill of SKILLS) {
  const src = join(PLUGIN, "skills", skill), dst = join(OUT, skill);
  mkdirSync(dst, { recursive: true });
  for (const d of ["references", "evals", "assets"]) if (existsSync(join(src, d))) cpSync(join(src, d), join(dst, d), { recursive: true });
  const scripts = existsSync(join(src, "scripts")) ? readdirSync(join(src, "scripts")).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)).filter((n) => !(n in REPLACED)) : [];
  for (const name of scripts) {
    const entry = join(src, "scripts", `${name}.ts`);
    // one bundle has one import.meta.url: an imported module's own "run as CLI" check must not fire inside it
    const onlyEntryIsMain = { name: "only-entry-is-main", setup(b) {
      b.onLoad({ filter: /\.ts$/ }, (a) => ({ loader: "ts", contents: a.path === entry ? readFileSync(a.path, "utf-8") : readFileSync(a.path, "utf-8").replace(/isMain\(import\.meta\.url\)/g, "false").replace(/import\.meta\.url === pathToFileURL\(resolve\(process\.argv\[1\]\)\)\.href/g, "false") }));
    } };
    await build({
      entryPoints: [entry], outfile: join(dst, "scripts", `${name}.mjs`), bundle: true, platform: "node", format: "esm", target: "node22", plugins: [onlyEntryIsMain],
      banner: { js: `// Bundled from the agentic-qe plugin's skills/${skill}/scripts/${name}.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.\nimport { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);` },
      logLevel: "warning"
    });
    count++;
  }
  const md = readFileSync(join(src, "SKILL.md"), "utf-8");
  const fm = /^---\n[\s\S]*?\n---\n/.exec(md)?.[0] ?? "";
  writeFileSync(join(dst, "SKILL.md"), mcpText(fm, scripts) + `\n<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files run with node, and the qe_* tools replace the plugin's slash commands. -->\n` + mcpText(md.slice(fm.length), scripts));
}
console.log(`${SKILLS.length} skills, ${count} scripts bundled into ${OUT}`);
