// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0. Example skill script that writes qe-output/<app>/todo-report.json.
// It is not listed as read-only in skill.json, so the server asks the person before it runs.
// Usage: node save.mjs <app> [folder]
import { mkdirSync, writeFileSync } from "node:fs";
import { scan } from "./scan.mjs";

const [app, dir = "src"] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9-]*$/.test(app ?? "")) { console.error("usage: save.mjs <app> [folder]"); process.exit(2); }
const report = { created_at: new Date().toISOString(), folder: dir, ...scan(dir) };
mkdirSync(`qe-output/${app}`, { recursive: true });
writeFileSync(`qe-output/${app}/todo-report.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ written: `qe-output/${app}/todo-report.json`, count: report.count }));
