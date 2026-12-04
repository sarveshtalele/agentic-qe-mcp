// Copies the agentic-qe plugin's skills into skills/ and its agents into agents/, so the server has the same skills
// as the plugin: 11 capability skills (know-how the model loads) and 15 command skills (qe-*, the lifecycle steps).
// Each skill's scripts are bundled into one standalone JavaScript file (scripts/<name>.mjs) that runs with plain
// `node` on macOS, Linux and Windows: no TypeScript, no plugin checkout, no install. The server runs them through
// skill_run and workflow script steps. SKILL.md is rewritten for the server: qe-output/<app>/ instead of
// docs/qe/<app>/, .mjs instead of .ts, and the server's tools in place of the plugin's slash commands.
// skill.json (the server's metadata for a skill: action, scripts) is written by hand and kept.
// Run it where the plugin repository is checked out: PLUGIN_DIR=<plugin> node scripts/sync-skills.mjs (default: ..).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const PLUGIN = resolve(process.env.PLUGIN_DIR ?? join(HERE, ".."));
const OUT = join(HERE, "skills");
const CAPABILITY = ["analyzing-repositories", "authoring-user-stories", "building-qe-dashboard", "designing-test-cases", "executing-tests", "extracting-requirements", "generating-test-code", "generating-test-data", "healing-tests", "planning-tests", "tracing-coverage"];
const COMMAND = ["qe-start", "qe-discover", "qe-stories", "qe-requirements", "qe-plan", "qe-design", "qe-data", "qe-generate", "qe-execute", "qe-heal", "qe-trace", "qe-sync", "qe-sign", "qe-doctor", "qe-panel"];
/** Scripts the server does itself: not bundled; SKILL.md points to the tool or workflow step. */
const REPLACED = { "check-gate": "qe_gate_check", "build-trace-report": "qe_dashboard", "gate-report-md": "workflow_next (gate)", html: "qe_dashboard" };
/** Skills whose plugin scripts install or draw the plugin itself: the server has its own (qe_doctor, qe_dashboard). */
const NO_SCRIPTS = new Set(["qe-doctor", "qe-panel"]);
/** Their SKILL.md body is about the plugin's own scripts; the server's text replaces it (the frontmatter is kept). */
const BODY = {
  "qe-doctor": "# qe-doctor\n\nCall the `qe_doctor` tool and show its result. Read-only; it creates and changes nothing. Then suggest fixes for any failing check.\n",
  "qe-panel": "# qe-panel\n\nShow where a run stands: `skill_run` skill `qe-panel` action `qe_status` (or `workflow_status` for the step list). For the live browser dashboard call `qe_dashboard` and give the person the link it returns. Numbers you report come from these results only; never state counts of your own.\nGate checks and approvals: action `qe_gate_check` (read-only) and `qe_gate_approve` (asks the person through a form; never answer it for them).\n"
};

if (!existsSync(join(PLUGIN, "skills", CAPABILITY[0], "SKILL.md"))) { console.error(`plugin not found at ${PLUGIN}: set PLUGIN_DIR`); process.exit(2); }
const { build } = await import("esbuild");
/** script name -> the capability skill that ships it, for SKILL.md text naming another skill's script */
const OWNER = new Map(CAPABILITY.flatMap((c) => (existsSync(join(PLUGIN, "skills", c, "scripts")) ? readdirSync(join(PLUGIN, "skills", c, "scripts")).filter((f) => f.endsWith(".ts")).map((f) => [f.slice(0, -3), c]) : [])));

function mcpText(text, bundled) {
  let t = text.replace(/docs\/qe\//g, "qe-output/");
  for (const [name, tool] of Object.entries(REPLACED)) {
    t = t.replace(new RegExp(`\\s*Bash\\(node \\$\\{CLAUDE_SKILL_DIR\\}/scripts/${name}\\.ts \\*\\)`, "g"), "")
      .replace(new RegExp("`node \"\\$\\{CLAUDE_SKILL_DIR\\}/scripts/" + name + "\\.ts\"[^`]*`", "g"), `\`${tool}\``)
      .replace(new RegExp("`scripts/" + name + "\\.ts`", "g"), `\`${name}\` (built into the server: \`${tool}\`)`);
  }
  // another skill's gate check, and gates typed in chat: the server's gate step runs the check, then asks the person
  t = t.replace(/`node "\$\{CLAUDE_SKILL_DIR\}\/\.\.\/[\w-]+\/scripts\/check-gate\.ts"[^`]*--gate (\d)[^`]*`/g, "the Gate $1 check (the workflow's gate-$1 step, or skill_run skill qe-panel action qe_gate_check)")
    .replace(/types `approve gate (\d) for <app-name>`/g, "approves Gate $1 in the server's form (the workflow's gate step, or qe_gate_approve)");
  for (const name of bundled) t = t.replace(new RegExp(`scripts/${name}\\.ts`, "g"), `scripts/${name}.mjs`);
  // the plugin's chat-typed approvals, slash-command usage and Codex notes: the server asks through forms and takes input
  t = t.replace(/^This command ends at Gate (\d) \(([^)]+)\)\..*$/gm, "This skill ends at Gate $1 ($2). The server asks the person to approve it through a form when the gate's step runs (workflow_next, or the qe_gate_approve action); never approve it yourself or treat a chat message as an approval.")
    .replace(/(?:asks|ask) the (?:user|signer) to type `approve gate (\d)[^`]*`(?: \(or `reject gate \d`\))?/g, "asks the person to approve Gate $1 in the server's form")
    .replace(/waits for `approve gate (\d)[^`]*`/g, "waits for the person's Gate $1 approval in the server's form")
    .replace(/until the user types `approve gate N with gaps: <reason>`/g, "unless the person gives a reason to accept the gaps (withGaps on the gate step)")
    .replace(/`approve gate (\d)[^`]*`/g, "the server's Gate $1 form")
    .replace(/^Invoke: .*\n+/m, "")
    .replace(/## Usage\n+```[a-z]*\n[\s\S]*?```\n+/, "")
    .replace(/^On Codex, ask the user to type exactly `approve create[^\n]*$/gm, "The server writes every file itself, after its checks; files in the repository (tests, results) are written only after the person consents in the server's form.")
    .replace(/^Before creating any file or folder, list every path you will create and wait for the user's explicit yes\. Never create files or folders the user did not approve\. Every document you create starts with a metadata header \([^)]*\)\.$/gm, "Do not create files yourself: send your work as the step's input and the server saves it (JSON and Markdown, with a metadata header).")
    .replace(/`node "\$\{CLAUDE_SKILL_DIR\}\/scripts\/([\w-]+)\.mjs"\s*([^`]*)`/g, (m, n, rest) => `\`skill_run\` with script \`${n}\`${rest.trim() ? ` and args \`${rest.trim()}\`` : ""}`)
    .replace(/ In Codex, paths are relative to this skill's folder\./g, " Paths in args are relative to the repository.")
    .replace(/^In Codex, paths are relative to this skill's folder\.$/gm, "The server runs these scripts (skill_run with skill, script and args); paths in args are relative to the repository. By hand: node <skill folder>/scripts/<name>.mjs.")
    .replace(/Parse `\$ARGUMENTS`\. In Codex, read the arguments from the user's message\. /g, "The arguments map to the step's input (workflow_submit, or skill_run with input); the input schema the server returns is what counts. ");
  t = t.replace(/`([\w-]+)\.ts`/g, (m, n) => (OWNER.has(n) && !(n in REPLACED) ? `the ${n} script (skill_run skill ${OWNER.get(n)} script ${n})` : m));
  return t.replace(/\/agentic-qe:(qe-[a-z]+)(?: --serve(?: --link)?)?/g, (m, c) => (COMMAND.includes(c) ? `the ${c} skill (skill_run, or workflow_next in the qe-lifecycle workflow)` : m));
}

let count = 0;
for (const skill of [...CAPABILITY, ...COMMAND]) {
  const src = join(PLUGIN, "skills", skill), dst = join(OUT, skill);
  if (!existsSync(join(src, "SKILL.md"))) { console.error(`missing in the plugin: skills/${skill}/SKILL.md`); process.exit(2); }
  // replace what comes from the plugin, keep the server's own skill.json
  for (const d of ["SKILL.md", "scripts", "references", "evals", "assets"]) rmSync(join(dst, d), { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  for (const d of ["references", "evals", "assets"]) if (existsSync(join(src, d))) cpSync(join(src, d), join(dst, d), { recursive: true });
  const scripts = !NO_SCRIPTS.has(skill) && existsSync(join(src, "scripts")) ? readdirSync(join(src, "scripts")).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)).filter((n) => !(n in REPLACED)) : [];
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
  const fm = (/^---\n[\s\S]*?\n---\n/.exec(md)?.[0] ?? "").replace(/^allowed-tools:.*\n/m, "").replace(/^compatibility:.*\n/m, "");
  writeFileSync(join(dst, "SKILL.md"), mcpText(fm, scripts) + `\n<!-- Copied from the agentic-qe plugin for the MCP server (npm run skills): outputs are under qe-output/<app>/, scripts are bundled .mjs files the server runs, and skill_run / workflow_next replace the plugin's slash commands. -->\n` + (BODY[skill] ?? mcpText(md.slice(md.indexOf("\n---\n", 4) + 5), scripts)));
}
rmSync(join(HERE, "agents"), { recursive: true, force: true });
cpSync(join(PLUGIN, "agents"), join(HERE, "agents"), { recursive: true });
console.log(`${CAPABILITY.length + COMMAND.length} skills, ${count} scripts bundled into ${OUT}; agents copied`);
