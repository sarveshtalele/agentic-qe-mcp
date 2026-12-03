// Created 2026-12-03 22:24 IST by agentic-qe-mcp 0.1.0.
// SPEC-054: the live dashboard, end to end. A real MCP client drives the server over stdio (the person's form answers
// come from the elicitation handler), the browser opens the link qe_dashboard returns, and every change made through
// the tools shows up on the open page without a reload.
import { test, expect } from "@playwright/test";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "build", "index.js");
const APP = "shop";
let root, client, url, origin;
const answers = [];

const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: { app: APP, ...args } });
  if (r.isError) throw new Error(r.content.map((c) => c.text).join("\n"));
  return r.structuredContent;
};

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
  await call("qe_requirements_save", { requirements: [{ id: "REQ-CART-01", title: "Cart total", text: "total multiplies price by quantity and sums the lines", priority: "P1", area: "CART", evidence: { file: "src/cart.js", line: 1, quote: "i.price * i.qty" } }] });
  const d = await call("qe_dashboard", { port: 0 });
  url = d.data.url; origin = new URL(url).origin;
});

test.afterAll(async () => { await client?.close(); rmSync(root, { recursive: true, force: true }); });

test("refuses requests without the key, for another Host, and anything but GET", async ({ request }) => {
  expect((await request.get(`${origin}/api/apps`)).status()).toBe(403);
  expect((await request.get(`${origin}/?key=wrong`)).status()).toBe(403);
  expect((await request.get(`${origin}/api/apps`, { headers: { Host: `evil.example:${new URL(url).port}` } })).status()).toBe(421);
  expect((await request.post(url)).status()).toBe(405);
});

test("shows the run: gates, ledger, coverage counts and documents", async ({ page }) => {
  await page.goto(url);
  await expect(page).toHaveURL(`${origin}/#${APP}`);
  await expect(page.locator("#live")).toHaveText("live");
  await expect(page.locator('.gate[data-gate="0"]')).toHaveAttribute("data-state", "APPROVED");
  await expect(page.locator('.gate[data-gate="0"]')).toContainText("by Dash Tester");
  await expect(page.locator('.gate[data-gate="1"]')).toHaveAttribute("data-state", "PENDING");
  await expect(page.locator("#ledger")).toHaveAttribute("data-ok", "true");
  await expect(page.locator('[data-count="requirements"] b')).toHaveText("1");
  await page.getByRole("button", { name: "requirements.md" }).click();
  await expect(page.locator("#doc")).toContainText("REQ-CART-01");
  await expect(page.locator("#doc-title")).toHaveText("requirements/requirements.md");
});

test("updates live when a gate is approved through the tools", async ({ page }) => {
  await page.goto(url);
  await expect(page.locator('.gate[data-gate="1"]')).toHaveAttribute("data-state", "PENDING");
  answers.push({ decision: "approve", approver: "Dash Tester" });
  await call("qe_gate_approve", { gate: 1 });
  await expect(page.locator('.gate[data-gate="1"]')).toHaveAttribute("data-state", "APPROVED", { timeout: 5000 });
  await expect(page.locator('#progress tbody tr[data-tool="qe_gate_approve"]').first()).toBeVisible();
  await expect(page.locator("#progress tbody tr").first().locator("td").nth(3)).toHaveText("ok");
});

test("shows an edited approved gate as CHANGED, and a tampered ledger as broken", async ({ page }) => {
  await page.goto(url);
  await call("qe_requirements_save", { requirements: [{ id: "REQ-CART-01", title: "Cart total (edited)", text: "total multiplies price by quantity and sums the lines", priority: "P1", area: "CART", evidence: { file: "src/cart.js", line: 1 } }] });
  await expect(page.locator('.gate[data-gate="1"]')).toHaveAttribute("data-state", "CHANGED", { timeout: 5000 });
  const f = join(root, "qe-output", APP, "ledger.jsonl");
  const lines = readFileSync(f, "utf-8").trim().split("\n");
  const e = JSON.parse(lines[0]); e.detail = { forged: true }; lines[0] = JSON.stringify(e);
  writeFileSync(f, lines.join("\n") + "\n");
  await expect(page.locator("#ledger")).toHaveText(/BROKEN at line 1/, { timeout: 5000 });
});
