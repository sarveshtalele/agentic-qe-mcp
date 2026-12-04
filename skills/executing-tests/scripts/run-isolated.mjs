// Bundled from the agentic-qe plugin's skills/executing-tests/scripts/run-isolated.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/executing-tests/scripts/run-isolated.ts
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
function parseTestRunResult(total, passed, failed, durationMs) {
  if (total === 0) {
    return {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      durationMs,
      status: "INCONCLUSIVE"
    };
  }
  return {
    total,
    passed,
    failed,
    skipped: Math.max(0, total - passed - failed),
    durationMs,
    status: failed === 0 && passed > 0 ? "PASS" : "FAIL"
  };
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const [t, p, f, d] = process.argv.slice(2).map(Number);
  if ([t, p, f, d].some((n) => !Number.isFinite(n))) {
    console.error("usage: node run-isolated.ts <total> <passed> <failed> <durationMs>");
    process.exit(2);
  }
  console.log(JSON.stringify(parseTestRunResult(t, p, f, d), null, 2));
}
export {
  parseTestRunResult
};
