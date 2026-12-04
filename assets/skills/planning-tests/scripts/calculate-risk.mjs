// Bundled from the agentic-qe plugin's skills/planning-tests/scripts/calculate-risk.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/planning-tests/scripts/calculate-risk.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
function calculatePlanConfidence(controlsCovered, levelFit, scenariosDerivable) {
  const score = Math.max(0, Math.min(100, controlsCovered + levelFit + scenariosDerivable));
  let verdict = "REJECT";
  if (score === 100) {
    verdict = "APPROVED";
  } else if (score >= 70) {
    verdict = "REVISE";
  }
  return { score, verdict };
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node calculate-risk.ts <scores.json>");
    process.exit(2);
  }
  const s = JSON.parse(readFileSync(file, "utf-8"));
  console.log(JSON.stringify(calculatePlanConfidence(s.controlsCovered, s.levelFit, s.scenariosDerivable), null, 2));
}
export {
  calculatePlanConfidence
};
