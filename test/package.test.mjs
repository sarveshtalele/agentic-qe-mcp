// SPEC-066: what ships is consistent. The server reports the package version, and every script a skill's SKILL.md
// tells the agent to run exists as a bundled .mjs next to it (no .ts the user cannot run, no missing file).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { VERSION } from "../build/engine/workspace.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("SPEC-066: the server version is the package version", () => {
  assert.equal(VERSION, JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8")).version);
});

test("SPEC-066: every script a skill names is shipped as a runnable .mjs, and no skill points at docs/qe or a .ts script", () => {
  const skills = readdirSync(join(ROOT, "skills"));
  assert.equal(skills.length, 26); // 11 capability skills + 15 command skills (qe-*)
  for (const s of skills) {
    const md = readFileSync(join(ROOT, "skills", s, "SKILL.md"), "utf-8");
    assert.doesNotMatch(md, /scripts\/[\w-]+\.ts\b/, `${s}/SKILL.md names a .ts script`);
    assert.doesNotMatch(md, /docs\/qe\//, `${s}/SKILL.md points at the plugin's docs/qe/`);
    for (const [, name] of md.matchAll(/scripts\/([\w-]+\.mjs)/g)) assert.ok(existsSync(join(ROOT, "skills", s, "scripts", name)), `${s}: scripts/${name} is missing`);
    for (const [, rel] of md.matchAll(/\]\(((?:assets|references|scripts)\/[^)#\s]+)\)|`((?:assets|references)\/[\w./-]+)`/g).map((m) => [m[0], m[1] ?? m[2]])) assert.ok(existsSync(join(ROOT, "skills", s, rel)), `${s}: ${rel} is missing`);
  }
});

test("SPEC-066: run by a person, the binary answers --version and --help instead of waiting silently", async () => {
  const { execFileSync } = await import("node:child_process");
  const bin = join(ROOT, "build", "index.js");
  assert.equal(execFileSync(process.execPath, [bin, "--version"], { encoding: "utf-8" }).trim(), VERSION);
  assert.match(execFileSync(process.execPath, [bin, "--help"], { encoding: "utf-8" }), /This is an MCP server/);
});
