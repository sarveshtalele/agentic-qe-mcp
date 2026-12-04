// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0. Example skill script: prints TODO/FIXME comments as JSON; writes nothing.
// Usage: node scan.mjs [folder]   (the server runs it in the repository root)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function scan(dir) {
  const items = [];
  const walk = (d) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n.startsWith(".")) continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(m?[jt]sx?|py|java|cs|go|rb)$/.test(n))
        readFileSync(p, "utf-8").split("\n").forEach((t, i) => { if (/\b(TODO|FIXME)\b/.test(t)) items.push({ file: p, line: i + 1, text: t.trim().slice(0, 200) }); });
    }
  };
  walk(dir);
  return { count: items.length, items };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(scan(process.argv[2] ?? "src"), null, 2));
