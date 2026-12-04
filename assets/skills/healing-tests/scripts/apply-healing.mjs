// Bundled from the agentic-qe plugin's skills/healing-tests/scripts/apply-healing.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/healing-tests/scripts/apply-healing.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
function applySelectorPatch(testSourceCode, brokenSelector, healedSelector) {
  if (!testSourceCode.includes(brokenSelector)) {
    return {
      patchedCode: testSourceCode,
      success: false,
      assertionsIntact: true,
      replacementsCount: 0,
      error: `Broken selector '${brokenSelector}' not found in source code.`
    };
  }
  const assertionsBefore = countAssertions(testSourceCode);
  const patchedCode = testSourceCode.replaceAll(brokenSelector, healedSelector);
  const assertionsAfter = countAssertions(patchedCode);
  const assertionsIntact = assertionsBefore === assertionsAfter;
  if (!assertionsIntact) {
    return {
      patchedCode: testSourceCode,
      // revert
      success: false,
      assertionsIntact: false,
      replacementsCount: 0,
      error: "Healing rejected: Assertions were mutated during selector replacement."
    };
  }
  const replacementsCount = testSourceCode.split(brokenSelector).length - 1;
  return {
    patchedCode,
    success: true,
    assertionsIntact: true,
    replacementsCount
  };
}
function countAssertions(code) {
  const matches = code.match(/\b(expect|assert|should)\s*\(|\bto(Be|Equal|Have|Contain)\b/g);
  return matches ? matches.length : 0;
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const [file, broken, healed] = process.argv.slice(2);
  if (!file || !broken || !healed) {
    console.error("usage: node apply-healing.ts <test-file> <broken> <healed>");
    process.exit(2);
  }
  const r = applySelectorPatch(readFileSync(file, "utf-8"), broken, healed);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.success ? 0 : 1);
}
export {
  applySelectorPatch
};
