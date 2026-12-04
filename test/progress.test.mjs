// Created 2026-12-03 22:22 IST by agentic-qe-mcp 0.1.0.
// SPEC-026: where each scope keeps the per-run progress logs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { basename, dirname, join } from "node:path";
import { progressDir, scopeOf } from "../build/engine/progress.js";

test("SPEC-026: scope comes from AGENTIC_QE_MCP_SCOPE, default project", () => {
  assert.equal(scopeOf({}), "project");
  assert.equal(scopeOf({ AGENTIC_QE_MCP_SCOPE: "user" }), "user");
  assert.equal(scopeOf({ AGENTIC_QE_MCP_SCOPE: "global" }), "project");
});

test("SPEC-026: each scope has its own folder", () => {
  assert.equal(progressDir("/r/shop", "project"), join("/r/shop", ".agentic-qe-mcp", "runs"));
  assert.equal(progressDir("/r/shop", "local"), join("/r/shop", ".agentic-qe-mcp", "local", "runs"));
  const user = progressDir("/r/shop", "user", "/home/u");
  assert.equal(dirname(user), join("/home/u", ".agentic-qe-mcp", "runs"));
  assert.match(basename(user), /^shop-[0-9a-f]{8}$/);
});
