#!/usr/bin/env node
// Created 2026-12-03 22:10 IST by agentic-qe-mcp 0.1.0.
// stdio entry point. stdout carries only protocol messages; logs go to stderr.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";
import { startDashboard } from "./dashboard.js";
import { resolveRoot, VERSION } from "./engine/workspace.js";
const PKG = "github:sarveshtalele/agentic-qe-mcp";
const HELP = `agentic-qe-mcp ${VERSION}: a gated test engineering lifecycle as an MCP server.

This is an MCP server. Your MCP client (Claude Code, Claude Desktop, Codex,
Antigravity, VS Code) starts it and talks to it over stdin/stdout. Run in a
terminal by itself, it has nobody to talk to, so it prints this and exits.

Add it to a client, for example Claude Code (run in your project folder):
  claude mcp add --scope local --transport stdio agentic-qe -- npx -y ${PKG}
On Windows:
  claude mcp add --scope local --transport stdio agentic-qe -- cmd /c npx -y ${PKG}

Commands:
  npx -y ${PKG} --version              print the version
  npx -y ${PKG} --help                 print this help
  npx -y ${PKG} dashboard [root] [port] serve the dashboard for a repository

Guide: https://github.com/sarveshtalele/agentic-qe-mcp#readme
`;
const major = Number(process.versions.node.split(".")[0]);
const arg = process.argv[2];
if (major < 22) {
    console.error(`agentic-qe-mcp needs Node.js 22 or later; this is ${process.version}. Install it from https://nodejs.org`);
    process.exit(1);
}
else if (arg === "--version" || arg === "-v") {
    console.log(VERSION);
}
else if (arg === "--help" || arg === "-h" || arg === "help") {
    console.log(HELP);
}
else if (arg === "dashboard") {
    // serves the dashboard alone, for a person without an MCP client open
    const d = await startDashboard(resolveRoot(process.argv[3]), process.argv[4] ? Number(process.argv[4]) : undefined);
    console.error(`agentic-qe-mcp dashboard on 127.0.0.1:${d.port}. Open: ${d.url}`);
    setInterval(() => { }, 1 << 30);
}
else if (process.stdin.isTTY && !process.env.AGENTIC_QE_MCP_FORCE_STDIO) {
    // a person ran it in a terminal: an MCP client always pipes stdin, so explain instead of waiting silently
    console.error(HELP);
}
else {
    serveStdio(createServer, { onerror: (e) => console.error("agentic-qe-mcp:", e) });
    console.error(`agentic-qe-mcp ${VERSION} running on stdio, waiting for an MCP client`);
}
