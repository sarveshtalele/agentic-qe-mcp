// Bundled from the agentic-qe plugin's skills/generating-test-code/scripts/emit-tests.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/generating-test-code/scripts/emit-tests.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
var CASE_ID = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/;
var BAD_ROUTE = /[`'"\n\r\\]|\$\{/;
function generatePlaywrightTestTemplate(caseId, scenario, targetRoute, assertionCode) {
  if (!CASE_ID.test(caseId)) throw new Error(`invalid caseId '${caseId}': must match ${CASE_ID}`);
  if (BAD_ROUTE.test(targetRoute)) throw new Error("invalid path: must not contain backtick, ${, quotes, backslash or newlines");
  return `// CASE_ID: ${caseId}
import { test, expect } from '@playwright/test';

test.describe(${JSON.stringify(`${caseId}: ${scenario}`)}, () => {
  test('should execute scenario successfully', async ({ page }) => {
    const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
    await page.goto(\`\${baseUrl}${targetRoute}\`);
    ${assertionCode}
  });
});
`;
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node emit-tests.ts <spec.json>");
    process.exit(2);
  }
  const s = JSON.parse(readFileSync(file, "utf-8"));
  try {
    process.stdout.write(generatePlaywrightTestTemplate(s.caseId, s.scenario, s.route, s.assertion ?? ""));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
export {
  generatePlaywrightTestTemplate
};
