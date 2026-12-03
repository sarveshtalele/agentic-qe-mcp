// Created 2026-12-03 23:12 IST by agentic-qe-mcp 0.1.0.
// SPEC-064: runners resolve to `node <bin>` from the repository's node_modules on every OS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localBin } from "../build/tools/build.js";

test("SPEC-064: a package bin resolves to its JavaScript entry, string or map form", () => {
  const root = mkdtempSync(join(tmpdir(), "aqe-bin-"));
  try {
    mkdirSync(join(root, "node_modules", "vitest"), { recursive: true });
    writeFileSync(join(root, "node_modules", "vitest", "package.json"), JSON.stringify({ bin: { vitest: "./vitest.mjs" } }));
    assert.equal(localBin(root, "vitest", "vitest"), join(root, "node_modules", "vitest", "vitest.mjs"));
    mkdirSync(join(root, "node_modules", "@playwright", "test"), { recursive: true });
    writeFileSync(join(root, "node_modules", "@playwright", "test", "package.json"), JSON.stringify({ bin: "cli.js" }));
    assert.equal(localBin(root, "@playwright/test", "playwright"), join(root, "node_modules", "@playwright", "test", "cli.js"));
    assert.throws(() => localBin(root, "jest", "jest"), /jest is not installed in the repository/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
