// Created 2026-12-03 21:54 IST by agentic-qe-mcp 0.1.0.
// Run state of one app: run.json, the hash-chained ledger of gate decisions (SPEC-023), the fingerprint each approval
// stores so a later edit reopens the gate (SPEC-024), and the phase order (SPEC-025). Ported from the plugin's
// memory-logger.ts, on-decision.ts and fingerprint.ts, kept inside qe-output/<app>/ instead of a home-folder anchor.
import { createHash, createHmac } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { GATE_PHASES, PHASES } from "../vendor/layout.ts";
import { isInside } from "../vendor/util.ts";
import { appRel, fail, localIso, phaseRel, writeFile, type Ctx } from "./workspace.ts";

export const GATE_NAMES = ["Intake", "Requirements", "Plan", "Design", "Generate", "Release sign-off"];
export interface Run { app: string; mode: "greenfield" | "brownfield"; scope: string; frameworks: string[]; source: string; started_at: string; run_id?: string }
export interface LedgerEntry { at: string; event: string; gate?: number; decision?: "APPROVED" | "REJECTED"; approver?: string; withGaps?: string; fingerprint?: string; detail?: Record<string, unknown>; prev_hash: string; hash: string; hmac?: string }
export type GateState = "PENDING" | "APPROVED" | "REJECTED" | "CHANGED";

const GENESIS = "0".repeat(64);
const canon = (o: unknown): string => JSON.stringify(o, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ledgerRel = (app: string) => `${appRel(app)}/ledger.jsonl`;

export function readRun(root: string, app: string): Run | null {
  try { return JSON.parse(readFileSync(join(root, appRel(app), "run.json"), "utf-8")); } catch { return null; }
}
export function requireRun(root: string, app: string): Run {
  return readRun(root, app) ?? fail(`no run for ${app}: start it with qe_start (gate 0)`);
}
export const ctxOf = (root: string, app: string): Ctx => ({ root, app, mode: readRun(root, app)?.mode ?? "auto" });

function readLedger(root: string, app: string): LedgerEntry[] {
  const f = join(root, ledgerRel(app));
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** Appends one entry, chained to the last: hash = sha256(prev_hash + canonical entry). HMAC when AGENTIC_QE_MCP_LEDGER_KEY is set. */
export function appendLedger(root: string, app: string, rec: Omit<LedgerEntry, "prev_hash" | "hash" | "at" | "hmac">): LedgerEntry {
  const lines = readLedger(root, app);
  const prev = lines.length ? lines[lines.length - 1].hash : GENESIS;
  const body = { at: localIso(), ...rec };
  const hash = sha(prev + canon(body));
  const key = process.env.AGENTIC_QE_MCP_LEDGER_KEY;
  const entry: LedgerEntry = { ...body, prev_hash: prev, hash, ...(key ? { hmac: createHmac("sha256", key).update(hash).digest("hex") } : {}) };
  const f = join(root, ledgerRel(app));
  if (!existsSync(f)) writeFile(root, ledgerRel(app), "");
  appendFileSync(f, JSON.stringify(entry) + "\n");
  return entry;
}

/** SPEC-023: recomputes the chain; brokenAt is the 1-based line of the first bad entry. */
export function verifyLedger(root: string, app: string): { ok: boolean; entries: number; brokenAt?: number; reason?: string } {
  let lines: LedgerEntry[];
  try { lines = readLedger(root, app); } catch { return { ok: false, entries: 0, reason: "a ledger line is not JSON" }; }
  const key = process.env.AGENTIC_QE_MCP_LEDGER_KEY;
  let prev = GENESIS;
  for (let i = 0; i < lines.length; i++) {
    const { prev_hash, hash, hmac, ...rec } = lines[i];
    if (prev_hash !== prev || hash !== sha(prev + canon(rec))) return { ok: false, entries: lines.length, brokenAt: i + 1, reason: "hash chain broken" };
    if (key && hmac !== createHmac("sha256", key).update(hash).digest("hex")) return { ok: false, entries: lines.length, brokenAt: i + 1, reason: "bad or missing HMAC" };
    prev = hash;
  }
  return { ok: true, entries: lines.length };
}

/** SPEC-024: sha256 over every document (path and bytes) in the gate's phase folders, gate reports excluded. Gate 4
 *  also covers the test files its manifest lists, so editing a generated test after approval reopens Gate 4. */
export function fingerprint(root: string, app: string, gate: number): string {
  const h = createHash("sha256");
  for (const id of GATE_PHASES[gate] ?? []) {
    const dir = join(root, phaseRel(app, id));
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((n) => !/^gate-\d-report\./.test(n)).sort()) {
      const p = join(dir, f);
      if (statSync(p).isFile()) h.update(`${id}/${f}\0`).update(readFileSync(p)).update("\0");
    }
  }
  if (gate === 4) {
    let files: { path?: unknown }[] = [];
    try { files = JSON.parse(readFileSync(join(root, phaseRel(app, "generation"), "manifest.json"), "utf-8")).files ?? []; } catch { /* no manifest yet */ }
    for (const f of files) {
      const abs = resolve(root, String(f.path));
      if (isInside(root, abs) && existsSync(abs) && statSync(abs).isFile()) h.update(`test/${f.path}\0`).update(readFileSync(abs)).update("\0");
    }
  }
  return h.digest("hex");
}

/** Latest decision per gate, and whether the approved documents changed since. */
export function gateStatus(root: string, app: string): Record<number, { state: GateState; at?: string; approver?: string; withGaps?: string }> {
  const latest: Record<number, LedgerEntry> = {};
  for (const e of readLedger(root, app)) if (e.event === "gate" && e.gate !== undefined && e.decision) latest[e.gate] = e;
  const out: Record<number, { state: GateState; at?: string; approver?: string; withGaps?: string }> = {};
  for (let g = 0; g <= 5; g++) {
    const e = latest[g];
    if (!e) { out[g] = { state: "PENDING" }; continue; }
    const changed = e.decision === "APPROVED" && !!e.fingerprint && e.fingerprint !== fingerprint(root, app, g);
    out[g] = { state: changed ? "CHANGED" : e.decision!, at: e.at, approver: e.approver, withGaps: e.withGaps };
  }
  return out;
}

export const isApproved = (root: string, app: string, gate: number) => gateStatus(root, app)[gate].state === "APPROVED";

/** SPEC-025: a phase tool runs only after the gate before it is approved and unchanged. */
export function requireGate(root: string, app: string, gate: number, what: string): void {
  requireRun(root, app);
  const s = gateStatus(root, app)[gate];
  if (s.state !== "APPROVED") fail(`${what} needs Gate ${gate} (${GATE_NAMES[gate]}) approved first; it is ${s.state}${s.state === "CHANGED" ? " (its documents changed after approval: run qe_gate_approve again)" : ""}`);
}

/** The gate whose phase folder holds a document, for "reopens gate N" notes. */
export const gateOfPhase = (phase: string): number | undefined => {
  const p = PHASES.find((x) => x.id === phase);
  return p?.gate ?? Number(Object.entries(GATE_PHASES).find(([, ids]) => ids.includes(phase))?.[0]);
};
