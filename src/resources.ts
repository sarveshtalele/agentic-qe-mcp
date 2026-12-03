// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0.
// Read-only resources (SPEC-053): qe://<app>/coverage-map (computed now, nothing written), qe://<app>/ledger and
// qe://<app>/doc/<phase>/<file> (a saved document). Paths are checked to stay inside the app's output folder.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/server";
import { PHASES } from "./vendor/layout.ts";
import { buildCoverage, checkGate } from "./engine/coverage.ts";
import { gateStatus, verifyLedger } from "./engine/state.ts";
import { appRel, checkApp, inside, OUT, phaseRel, resolveRoot } from "./engine/workspace.ts";

const apps = (root: string) => existsSync(join(root, OUT)) ? readdirSync(join(root, OUT)).filter((a) => existsSync(join(root, OUT, a, "run.json"))) : [];
const json = (uri: URL, v: unknown) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(v, null, 2) }] });
const one = (v: string | string[]) => (Array.isArray(v) ? v[0] : v);

export function registerResources(server: McpServer) {
  server.registerResource("coverage-map", new ResourceTemplate("qe://{app}/coverage-map", { list: async () => ({ resources: apps(resolveRoot()).map((a) => ({ uri: `qe://${a}/coverage-map`, name: `${a} coverage map` })) }) }),
    { title: "Coverage map and gate checks", description: "Requirement -> scenario -> case -> test -> result, every gate's check and the gate states, computed now", mimeType: "application/json" },
    async (uri, v) => {
      const root = resolveRoot(), app = checkApp(one(v.app));
      const cov = buildCoverage(root, app);
      return json(uri, { gates: gateStatus(root, app), checks: [1, 2, 3, 4, 5].map((g) => checkGate(cov, g)), coverage: cov });
    });

  server.registerResource("ledger", new ResourceTemplate("qe://{app}/ledger", { list: async () => ({ resources: apps(resolveRoot()).map((a) => ({ uri: `qe://${a}/ledger`, name: `${a} ledger` })) }) }),
    { title: "Gate ledger", description: "The hash-chained ledger of gate decisions and run events, with its verification", mimeType: "application/json" },
    async (uri, v) => {
      const root = resolveRoot(), app = checkApp(one(v.app));
      const f = join(root, appRel(app), "ledger.jsonl");
      return json(uri, { verification: verifyLedger(root, app), entries: existsSync(f) ? readFileSync(f, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [] });
    });

  server.registerResource("document", new ResourceTemplate("qe://{app}/doc/{phase}/{file}", {
    list: async () => {
      const root = resolveRoot();
      return { resources: apps(root).flatMap((a) => PHASES.flatMap((p) => { const d = join(root, phaseRel(a, p.id)); return existsSync(d) ? readdirSync(d).filter((n) => /\.(json|md|csv)$/.test(n)).map((n) => ({ uri: `qe://${a}/doc/${p.id}/${n}`, name: `${a} ${p.dir}/${n}` })) : []; })) };
    }
  }), { title: "Saved document", description: "A JSON, Markdown or CSV document of a phase (phase ids: intake, discovery, requirements, plan, design, generation, execution, healing, traceability, release)" },
    async (uri, v) => {
      const root = resolveRoot(), app = checkApp(one(v.app)), phase = one(v.phase), file = one(v.file);
      if (!/^[\w.-]+\.(json|md|csv)$/.test(file)) throw new Error("file must be a .json, .md or .csv name");
      const abs = inside(root, `${phaseRel(app, phase)}/${file}`);
      if (!existsSync(abs) || !statSync(abs).isFile()) throw new Error(`${phase}/${file} does not exist for ${app}`);
      const mimeType = file.endsWith(".json") ? "application/json" : file.endsWith(".csv") ? "text/csv" : "text/markdown";
      return { contents: [{ uri: uri.href, mimeType, text: readFileSync(abs, "utf-8") }] };
    });
}
