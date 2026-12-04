// Created 2026-12-04 IST by agentic-qe-mcp 0.3.0. Example hook: the todo-scan skill may only scan folders under src/.
export default function onlySrc(e) {
  if (e.skill !== "todo-scan") return undefined;
  const folder = e.script === "save" ? e.args?.[1] : e.args?.[0];
  if (folder && folder !== "src" && !String(folder).startsWith("src/")) return { deny: `todo-scan scans src/ only, not ${folder}` };
  return undefined;
}
