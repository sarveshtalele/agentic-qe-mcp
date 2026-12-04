// Builds dist/agentic-qe.mcpb, the Claude Desktop extension: one bundled server file (no node_modules), the skills and
// skills, agents, hooks and workflows, and a manifest (MCPB 0.3) that lists every tool and prompt the built server offers, so Claude Desktop shows
// each tool before install and lets the person allow or block it. The project folder is asked at install time.
// Run: npm run pack:mcpb (after npm run build). Install: double-click the file, or Settings > Extensions > Install.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, "dist", "mcpb"), FILE = join(ROOT, "dist", "agentic-qe.mcpb");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));

const client = new Client({ name: "pack-mcpb", version: "0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(ROOT, "build", "index.js")], stderr: "ignore" }));
const { tools } = await client.listTools(), { prompts } = await client.listPrompts();
await client.close();

rmSync(join(ROOT, "dist"), { recursive: true, force: true });
const entry = join(ROOT, "src", "index.ts");
// one bundle has one import.meta.url: a vendored module's own "run as CLI" check must not fire inside it
const onlyEntryIsMain = { name: "only-entry-is-main", setup(b) {
  b.onLoad({ filter: /\.ts$/ }, (a) => ({ loader: "ts", contents: a.path === entry ? readFileSync(a.path, "utf-8") : readFileSync(a.path, "utf-8").replace(/isMain\(import\.meta\.url\)/g, "false").replace(/import\.meta\.url === pathToFileURL\(resolve\(process\.argv\[1\]\)\)\.href/g, "false") }));
} };
await build({
  entryPoints: [entry], outfile: join(OUT, "server", "index.js"), bundle: true, platform: "node", format: "esm", target: "node22", plugins: [onlyEntryIsMain],
  banner: { js: `import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);` }, logLevel: "warning"
});
for (const d of ["skills", "agents", "hooks", "workflows"]) cpSync(join(ROOT, d), join(OUT, d), { recursive: true }); // server/../<dir>, as in the npm layout
writeFileSync(join(OUT, "package.json"), JSON.stringify({ type: "module" }));
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({
  manifest_version: "0.3", name: "agentic-qe", display_name: "agentic-qe", version: pkg.version,
  description: "Gated QE lifecycle for one repository: requirements, plan, design, tests, execution, traceability and release sign-off.",
  long_description: "Each phase is saved as JSON and Markdown under qe-output/<app>/ in the project folder you choose. Gates are approved by you through forms, never by the model. A local dashboard shows the run and lets you edit its documents.",
  author: { name: "Sarvesh Talele", url: "https://github.com/sarveshtalele" },
  repository: { type: "git", url: "https://github.com/sarveshtalele/agentic-qe-mcp.git" },
  homepage: "https://github.com/sarveshtalele/agentic-qe-mcp", support: "https://github.com/sarveshtalele/agentic-qe-mcp/issues",
  server: { type: "node", entry_point: "server/index.js", mcp_config: { command: "node", args: ["${__dirname}/server/index.js"], env: { QE_ROOT: "${user_config.project_dir}", AGENTIC_QE_MCP_SCOPE: "${user_config.scope}" } } },
  tools: tools.map((t) => ({ name: t.name, description: t.title ?? t.description.split(". ")[0] })),
  prompts: prompts.map((p) => ({ name: p.name, description: p.description ?? "", text: `Run the ${p.name} step of the agentic-qe lifecycle.` })),
  tools_generated: false, prompts_generated: true, keywords: ["testing", "qa", "quality engineering", "traceability", "test generation"],
  compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: ">=22.0.0" } },
  user_config: {
    project_dir: { type: "directory", title: "Project folder", description: "The repository to test. qe-output/ is written inside it.", required: true },
    scope: { type: "string", title: "Progress log scope", description: "project (default): <project>/.agentic-qe-mcp/runs; local: same, git-ignored; user: in your home folder", default: "project", required: false }
  }
}, null, 2) + "\n");

// zip it (the vendored writer, built with the server)
const { buildZip } = await import(pathToFileURL(join(ROOT, "build", "vendor", "zip.js")).href);
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push({ name: relative(OUT, p).split("\\").join("/"), data: readFileSync(p) }); } };
walk(OUT);
writeFileSync(FILE, buildZip(files));
console.error(`${relative(ROOT, FILE)}: ${tools.length} tools, ${prompts.length} prompts, ${files.length} files, ${(statSync(FILE).size / 1024).toFixed(0)} KB`);
