// Created 2026-12-03 21:52 IST by agentic-qe-mcp 0.1.0.
// The two helpers the copied plugin modules import from the plugin's hooks/src/hook-common.ts, unchanged.
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function isInside(root: string, abs: string): boolean {
  const rel = relative(root, abs);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function isMain(metaUrl: string): boolean {
  return !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(metaUrl);
}
