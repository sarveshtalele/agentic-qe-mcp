// Bundled from the agentic-qe plugin's skills/tracing-coverage/scripts/build-matrix.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/tracing-coverage/scripts/build-matrix.ts
import { readFileSync } from "node:fs";

// ../hooks/src/hook-common.ts
import { join, resolve, relative, isAbsolute, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

// ../hooks/src/memory-logger.ts
var GENESIS = "0".repeat(64);

// ../hooks/src/hook-common.ts
function isMain(metaUrl) {
  return !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(metaUrl);
}

// ../skills/tracing-coverage/scripts/build-matrix.ts
function buildTraceabilityMatrix(requirementIds, testCases) {
  const entries = requirementIds.map((reqId) => {
    const matchingCases = testCases.filter((tc) => tc.requirementId === reqId).map((tc) => tc.caseId);
    return {
      requirementId: reqId,
      testCaseIds: matchingCases,
      covered: matchingCases.length > 0
    };
  });
  const coveredCount = entries.filter((e) => e.covered).length;
  const coveragePercent = entries.length > 0 ? coveredCount / entries.length * 100 : 100;
  const uncoveredCount = entries.length - coveredCount;
  return { entries, coveragePercent, uncoveredCount };
}
if (isMain(import.meta.url)) {
  const [reqFile, caseFile, resFile] = process.argv.slice(2);
  if (!reqFile || !caseFile || !resFile) {
    console.error("usage: node build-matrix.ts <requirements.json> <cases.json> <results.json>");
    process.exit(2);
  }
  const load = (f, key) => {
    const j = JSON.parse(readFileSync(f, "utf-8"));
    if (Array.isArray(j)) return j;
    return Array.isArray(j[key]) ? j[key] : Object.values(j).find(Array.isArray) ?? [];
  };
  const reqs = load(reqFile, "stories").map((r) => typeof r === "string" ? r : r.id ?? r.requirementId);
  const cases = load(caseFile, "cases").map((c) => ({ caseId: c.caseId ?? c.tc_id, requirementId: c.requirementId ?? c.story_id }));
  const status = new Map(load(resFile, "results").map((r) => [r.caseId ?? r.tc_id, r.status]));
  const matrix = buildTraceabilityMatrix(reqs, cases);
  const orphanCases = cases.filter((c) => !reqs.includes(c.requirementId)).map((c) => c.caseId);
  const entries = matrix.entries.map((e) => ({ ...e, results: Object.fromEntries(e.testCaseIds.map((id) => [id, status.get(id) ?? "NOT_RUN"])) }));
  console.log(JSON.stringify({ ...matrix, entries, orphanCases }, null, 2));
}
export {
  buildTraceabilityMatrix
};
