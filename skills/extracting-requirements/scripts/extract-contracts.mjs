// Bundled from the agentic-qe plugin's skills/extracting-requirements/scripts/extract-contracts.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/extracting-requirements/scripts/extract-contracts.ts
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
function parseObservableRequirement(raw) {
  if (!raw.evidenceQuote || raw.evidenceQuote.trim().length === 0) {
    throw new Error(`Requirement ${raw.id} rejected: Mandatory evidenceQuote is missing.`);
  }
  return {
    ...raw,
    tier: raw.tier || "component"
  };
}
var isCli = !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
function quoteInSource(root, req) {
  const file = resolve(root, req.sourceFile);
  if (file !== resolve(root) && !file.startsWith(resolve(root) + sep)) return false;
  try {
    return readFileSync(file, "utf-8").includes(req.evidenceQuote.trim());
  } catch {
    return false;
  }
}
if (isCli) {
  const [file, flag, root] = process.argv.slice(2);
  if (!file) {
    console.error("usage: node extract-contracts.ts <requirements.json> [--root <repo>]");
    process.exit(2);
  }
  const reqs = JSON.parse(readFileSync(file, "utf-8"));
  const rejected = [];
  let accepted = 0;
  for (const r of reqs) {
    try {
      parseObservableRequirement(r);
      if (flag === "--root" && root && !quoteInSource(root, r)) throw new Error(`Requirement ${r.id} rejected: quote not found verbatim in ${r.sourceFile}.`);
      accepted++;
    } catch (e) {
      rejected.push({ id: r.id, error: e.message });
    }
  }
  console.log(JSON.stringify({ accepted, rejected }, null, 2));
  process.exit(rejected.length ? 1 : 0);
}
export {
  parseObservableRequirement,
  quoteInSource
};
