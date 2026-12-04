// Created 2026-12-03 22:24 IST by agentic-qe-mcp 0.1.0.
// SPEC-054 and SPEC-065: the live dashboard, end to end. A real MCP client drives the server over stdio (the person's
// form answers come from the elicitation handler), the browser opens the link qe_dashboard returns, and the page shows
// the run like the plugin dashboard does: overview, gates, documents, editing with save, ZIP and live updates.
import { test, expect } from "@playwright/test";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { route } from "./route.mjs";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "build", "index.js");
const APP = "shop";
let root, client, url, origin;
const answers = [];

const call = async (name, args = {}) => {
  const r = await client.callTool(route(name, { app: APP, ...args }));
  if (r.isError) throw new Error(r.content.map((c) => c.text).join("\n"));
  return r.structuredContent;
};
const REQ = { id: "REQ-CART-01", title: "Cart total", text: "total multiplies price by quantity and sums the lines", priority: "P1", area: "CART", evidence: { file: "src/cart.js", line: 1, quote: "i.price * i.qty" } };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "aqe-dash-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src", "cart.js"), "export const total = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);\n");
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "shop", type: "module", scripts: { test: "node --test" } }));
  client = new Client({ name: "dash-e2e", version: "0" }, { capabilities: { elicitation: { form: {} } } });
  client.setRequestHandler("elicitation/create", async () => { const a = answers.shift(); return a ? { action: "accept", content: a } : { action: "cancel" }; });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER], env: { ...process.env, QE_ROOT: root }, stderr: "ignore" }));
  answers.push({ decision: "approve", approver: "Dash Tester" });
  await call("qe_start");
  await call("qe_discover");
  await call("qe_requirements_save", { requirements: [REQ] });
  const d = await call("qe_dashboard", { port: 0 });
  url = d.data.url; origin = new URL(url).origin;
});

test.afterAll(async () => { await client?.close(); rmSync(root, { recursive: true, force: true }); });

test("refuses requests without the cookie, for another Host or Origin, saves without the page token, and other methods", async ({ request }) => {
  expect((await request.get(`${origin}/api/state`)).status()).toBe(403);
  expect((await request.get(`${origin}/?key=wrong`)).status()).toBe(403);
  expect((await request.get(`${origin}/api/state`, { headers: { Host: `evil.example:${new URL(url).port}` } })).status()).toBe(421);
  expect((await request.post(url)).status()).toBe(405);
  await request.get(url); // signs in (cookie)
  expect((await request.get(`${origin}/api/state`)).status()).toBe(200);
  expect((await request.get(`${origin}/api/state`, { headers: { Origin: "http://evil.example" } })).status()).toBe(403);
  expect((await request.put(`${origin}/api/file`, { data: { path: `qe-output/${APP}/02-requirements/requirements.md`, content: "x", baseSha: "0" } })).status()).toBe(403);
  expect((await request.get(`${origin}/api/file?path=${encodeURIComponent("src/cart.js")}`)).status()).toBe(403);
  expect((await request.get(`${origin}/api/file?path=${encodeURIComponent("../etc/passwd")}`)).status()).toBe(400);
});

test("overview shows the verdict, gates, coverage and next step; every view renders without page errors", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await expect(page.locator("header")).toContainText(APP);
  await expect(page.getByText("Live")).toBeVisible();
  await expect(page.locator(".verdict .v")).toHaveText("INCONCLUSIVE");
  await expect(page.locator(".gate-card").first()).toContainText("APPROVED");
  await expect(page.locator(".gate-card").nth(1)).toContainText("PENDING");
  await expect(page.getByText("workflow_next app shop (step gate-1)").first()).toBeVisible();
  for (const v of ["gate/0", "gate/1", "gate/2", "gate/3", "gate/4", "gate/5", "requirements", "cases", "trace", "results", "defects", "evidence", "activity"]) {
    await page.evaluate((h) => { location.hash = "#/" + h; }, v);
    await expect(page.locator("main h1")).toBeVisible();
  }
  await page.evaluate(() => { location.hash = "#/requirements"; });
  await expect(page.locator("main")).toContainText("REQ-CART-01");
  await page.evaluate(() => { location.hash = "#/activity"; });
  await expect(page.locator("main")).toContainText("Gate 0 APPROVED by Dash Tester");
  await expect(page.locator("main")).toContainText("action qe_requirements_save");
  expect(errors).toEqual([]);
});

test("updates live when a gate is approved through the tools", async ({ page }) => {
  await page.goto(url + "#/gate/1");
  await page.goto(`${origin}/#/gate/1`);
  await expect(page.locator(".page-head")).toContainText("PENDING");
  answers.push({ decision: "approve", approver: "Dash Tester" });
  await call("qe_gate_approve", { gate: 1 });
  await expect(page.locator(".page-head")).toContainText("APPROVED", { timeout: 6000 });
});

test("edits and saves a document; the approved gate reopens and must be approved again", async ({ page }) => {
  await page.goto(url);
  await page.goto(`${origin}/#/gate/1`);
  await page.getByRole("button", { name: /requirements\.md/ }).first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const ta = page.locator("textarea");
  await ta.fill((await ta.inputValue()) + "\nReviewed in the dashboard.\n");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Reopened Gate 1")).toBeVisible();
  expect(readFileSync(join(root, "qe-output", APP, "02-requirements", "requirements.md"), "utf-8")).toContain("Reviewed in the dashboard.");
  await expect(page.locator(".page-head")).toContainText("REOPENED", { timeout: 6000 });
  const status = await call("qe_status");
  expect(JSON.stringify(status)).toContain("CHANGED");
});

test("server-owned files cannot be edited, and the run downloads as a ZIP", async ({ request }) => {
  await request.get(url);
  const f = await (await request.get(`${origin}/api/file?path=${encodeURIComponent(`qe-output/${APP}/ledger.jsonl`)}`)).json();
  expect(f.editable).toBe(false);
  const z = await request.get(`${origin}/api/download.zip`);
  expect(z.status()).toBe(200);
  expect((await z.body()).subarray(0, 2).toString()).toBe("PK");
});

test("shows a tampered ledger as not trusted", async ({ page }) => {
  const f = join(root, "qe-output", APP, "ledger.jsonl");
  const lines = readFileSync(f, "utf-8").trim().split("\n");
  const e = JSON.parse(lines[0]); e.detail = { forged: true }; lines[0] = JSON.stringify(e);
  writeFileSync(f, lines.join("\n") + "\n");
  await page.goto(url);
  await expect(page.getByText("the ledger is not trusted")).toBeVisible({ timeout: 6000 });
});
