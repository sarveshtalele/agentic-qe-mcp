#!/usr/bin/env node
// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0.
// stdio entry point. stdout carries only protocol messages; logs go to stderr.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";
import { startDashboard } from "./dashboard.js";
import { resolveRoot } from "./engine/workspace.js";
// `agentic-qe-mcp dashboard [root] [port]` serves the dashboard alone, for a person without an MCP client open.
if (process.argv[2] === "dashboard") {
    const d = await startDashboard(resolveRoot(process.argv[3]), process.argv[4] ? Number(process.argv[4]) : undefined);
    console.error(`agentic-qe-mcp dashboard on 127.0.0.1:${d.port}. Open: ${d.url}`);
    setInterval(() => { }, 1 << 30);
}
else {
    serveStdio(createServer, { onerror: (e) => console.error("agentic-qe-mcp:", e) });
    console.error("agentic-qe-mcp running on stdio");
}
