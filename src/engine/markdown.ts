// Created 2026-12-03 21:53 IST by agentic-qe-mcp 0.1.0.
// Markdown rendering of any saved document: arrays of flat objects become tables, everything else nested lists.
// Phase tools may pass their own Markdown; this is the default so every JSON has a readable twin (SPEC-012).

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  const s = Array.isArray(v) ? v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
};

export function table(rows: Record<string, unknown>[], cols?: string[]): string {
  if (!rows.length) return "_none_\n";
  const keys = cols ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [`| ${keys.join(" | ")} |`, `|${keys.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${keys.map((k) => cell(r[k])).join(" | ")} |`)].join("\n") + "\n";
}

const flat = (o: unknown): o is Record<string, unknown> => !!o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every((v) => v === null || typeof v !== "object" || (Array.isArray(v) && v.every((x) => typeof x !== "object")));

function section(key: string, v: unknown, depth: number): string {
  const h = "#".repeat(Math.min(6, depth));
  if (Array.isArray(v)) {
    if (v.length && v.every((x) => flat(x))) return `${h} ${key}\n\n${table(v as Record<string, unknown>[])}\n`;
    if (v.every((x) => typeof x !== "object")) return `${h} ${key}\n\n${v.length ? v.map((x) => `- ${cell(x)}`).join("\n") : "_none_"}\n\n`;
    return `${h} ${key}\n\n${v.map((x, i) => section(`${key} ${i + 1}`, x, depth + 1)).join("")}`;
  }
  if (v && typeof v === "object") {
    const scalars = Object.entries(v).filter(([, x]) => x === null || typeof x !== "object" || (Array.isArray(x) && x.every((y) => typeof y !== "object")));
    const nested = Object.entries(v).filter(([, x]) => !(x === null || typeof x !== "object" || (Array.isArray(x) && x.every((y) => typeof y !== "object"))));
    return `${h} ${key}\n\n${scalars.map(([k, x]) => `- **${k}**: ${cell(x)}`).join("\n")}${scalars.length ? "\n\n" : ""}${nested.map(([k, x]) => section(k, x, depth + 1)).join("")}`;
  }
  return `${h} ${key}\n\n${cell(v)}\n\n`;
}

export function toMarkdown(title: string, body: Record<string, unknown>): string {
  return `# ${title}\n\n` + Object.entries(body).map(([k, v]) => section(k, v, 2)).join("");
}
