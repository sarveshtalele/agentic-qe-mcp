// Bundled from the agentic-qe plugin's skills/designing-test-cases/scripts/generate-cases.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/designing-test-cases/scripts/generate-cases.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
function validateDesignCase(c) {
  if (!c.caseId || !c.scenario || !c.expectedResult) {
    throw new Error(`Invalid test case: missing caseId, scenario, or expectedResult.`);
  }
  if (!c.oracle || !c.oracle.kind) {
    throw new Error(`Test case ${c.caseId} missing deterministic oracle classification.`);
  }
  return true;
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node generate-cases.ts <cases.json>");
    process.exit(2);
  }
  const cases = JSON.parse(readFileSync(file, "utf-8"));
  const errors = [];
  for (const c of cases) {
    try {
      validateDesignCase(c);
    } catch (e) {
      errors.push(e.message);
    }
  }
  console.log(JSON.stringify({ count: cases.length, errors }, null, 2));
  process.exit(errors.length ? 1 : 0);
}
export {
  validateDesignCase
};
