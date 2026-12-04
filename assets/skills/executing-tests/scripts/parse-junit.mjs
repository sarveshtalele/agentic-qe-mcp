// Bundled from the agentic-qe plugin's skills/executing-tests/scripts/parse-junit.ts by scripts/sync-skills.mjs. Do not edit: edit the plugin and run the sync.
import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);

// ../skills/executing-tests/scripts/parse-junit.ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
var MAX_BYTES = 5 * 1024 * 1024;
var nextIndex = (hay, needle) => {
  let at = -2;
  return (from) => at === -1 ? -1 : at >= from ? at : at = hay.indexOf(needle, from);
};
function findFailure(inner2) {
  const start = /<(failure|error)\b/g;
  const close = { failure: nextIndex(inner2, "</failure>"), error: nextIndex(inner2, "</error>") };
  for (let m; m = start.exec(inner2); ) {
    const gt = inner2.indexOf(">", start.lastIndex);
    if (gt < 0) return null;
    const attrs = inner2.slice(start.lastIndex, gt);
    if (attrs.endsWith("/")) return { attrs };
    const end = close[m[1]](gt + 1);
    if (end >= 0) return { attrs, body: inner2.slice(gt + 1, end) };
  }
  return null;
}
var caseIdOf = (s) => s.match(/tc[_-]?([a-z][a-z0-9]*?)[_-]?(\d{3,})/i)?.slice(1, 3).map((x, i) => i ? x : x.toUpperCase()).join("-").replace(/^/, "TC-") ?? null;
function parseJUnitXml(xmlContent) {
  if (!xmlContent || xmlContent.trim().length === 0) {
    return {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      durationMs: 0,
      status: "INCONCLUSIVE",
      failures: [],
      cases: []
    };
  }
  if (xmlContent.length > MAX_BYTES) {
    return { total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0, status: "INCONCLUSIVE", reason: `JUnit XML is larger than ${MAX_BYTES / 1024 / 1024} MB; not parsed`, failures: [], cases: [] };
  }
  if (/<TestRun\b/.test(xmlContent.slice(0, 2e3)) && xmlContent.includes("<UnitTestResult")) return parseTrx(xmlContent);
  const testsMatch = xmlContent.match(/tests="(\d+)"/);
  const failuresMatch = xmlContent.match(/failures="(\d+)"/);
  const errorsMatch = xmlContent.match(/errors="(\d+)"/);
  const skippedMatch = xmlContent.match(/skipped="(\d+)"/);
  const timeMatch = xmlContent.match(/time="([\d.]+)"/);
  const total = testsMatch ? parseInt(testsMatch[1], 10) : 0;
  const failuresCount = failuresMatch ? parseInt(failuresMatch[1], 10) : 0;
  const errorsCount = errorsMatch ? parseInt(errorsMatch[1], 10) : 0;
  const skipped = skippedMatch ? parseInt(skippedMatch[1], 10) : 0;
  const durationSec = timeMatch ? parseFloat(timeMatch[1]) : 0;
  const durationMs = Math.round(durationSec * 1e3);
  const totalFailed = failuresCount + errorsCount;
  const passed = Math.max(0, total - totalFailed - skipped);
  const failures = [];
  const attr = (s, name) => s.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "";
  const cases = [];
  const closeTag = nextIndex(xmlContent, "</testcase>");
  const gtAt = nextIndex(xmlContent, ">");
  for (let pos = 0; ; ) {
    const s0 = xmlContent.indexOf("<testcase", pos);
    if (s0 < 0) break;
    const gt = gtAt(s0);
    if (gt < 0) break;
    if (!/[\s\/>]/.test(xmlContent[s0 + 9] ?? "x")) {
      pos = s0 + 9;
      continue;
    }
    const attrs = xmlContent.slice(s0 + 9, gt);
    let innerContent = "";
    pos = gt + 1;
    if (!attrs.endsWith("/")) {
      const end = closeTag(gt + 1);
      if (end < 0) continue;
      innerContent = xmlContent.slice(gt + 1, end);
      pos = end + "</testcase>".length;
    }
    const failureBlock = findFailure(innerContent);
    const testName = attr(attrs, "name");
    const className = attr(attrs, "classname");
    cases.push({ testName, className, caseId: caseIdOf(`${className} ${testName}`), durationMs: Math.round(parseFloat(attr(attrs, "time")) * 1e3) || 0, status: failureBlock ? "FAIL" : /<skipped\b/.test(innerContent) ? "SKIPPED" : "PASS" });
    if (failureBlock) {
      failures.push({
        testName,
        className,
        failureMessage: attr(failureBlock.attrs, "message") || "Test execution assertion failed",
        stackTrace: failureBlock.body ? failureBlock.body.trim() : ""
      });
    }
  }
  let status = "PASS";
  if (total === 0) {
    status = "INCONCLUSIVE";
  } else if (totalFailed > 0) {
    status = "FAIL";
  }
  return {
    total,
    passed,
    failed: totalFailed,
    skipped,
    durationMs,
    status,
    failures,
    cases
  };
}
var unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#xD;|&#13;/g, "").replace(/&#xA;|&#10;/g, "\n").replace(/&amp;/g, "&");
var inner = (s, tag) => {
  const a = s.indexOf(`<${tag}>`);
  if (a < 0) return "";
  const b = s.indexOf(`</${tag}>`, a);
  return b < 0 ? "" : unesc(s.slice(a + tag.length + 2, b)).trim();
};
function parseTrx(xml) {
  const attr = (s, name) => s.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? "";
  const classOf = /* @__PURE__ */ new Map();
  for (let pos = 0; ; ) {
    const s0 = xml.indexOf("<UnitTest ", pos);
    if (s0 < 0) break;
    const end = xml.indexOf("</UnitTest>", s0);
    const block = xml.slice(s0, end < 0 ? xml.indexOf(">", s0) + 1 : end);
    const tm = block.indexOf("<TestMethod");
    if (tm >= 0) classOf.set(attr(block.slice(0, block.indexOf(">") + 1), "id"), attr(block.slice(tm, block.indexOf(">", tm) + 1), "className"));
    pos = end < 0 ? s0 + 10 : end + 11;
  }
  const cases = [];
  const failures = [];
  let durationMs = 0;
  for (let pos = 0; ; ) {
    const s0 = xml.indexOf("<UnitTestResult", pos);
    if (s0 < 0) break;
    const gt = xml.indexOf(">", s0);
    if (gt < 0) break;
    const attrs = xml.slice(s0, gt + 1);
    let body = "";
    pos = gt + 1;
    if (!attrs.endsWith("/>")) {
      const end = xml.indexOf("</UnitTestResult>", gt);
      if (end >= 0) {
        body = xml.slice(gt + 1, end);
        pos = end + 17;
      }
    }
    const testName = unesc(attr(attrs, "testName"));
    const className = classOf.get(attr(attrs, "testId")) ?? "";
    const outcome = attr(attrs, "outcome");
    const status = outcome === "Passed" ? "PASS" : /^(Failed|Error|Timeout|Aborted)$/.test(outcome) ? "FAIL" : "SKIPPED";
    const d = /^(\d+):(\d+):([\d.]+)$/.exec(attr(attrs, "duration"));
    const ms = d ? Math.round((Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])) * 1e3) : 0;
    durationMs += ms;
    cases.push({ testName, className, caseId: caseIdOf(`${className} ${testName}`), durationMs: ms, status });
    if (status === "FAIL") failures.push({ testName, className, failureMessage: inner(body, "Message") || `Test outcome ${outcome}`, stackTrace: inner(body, "StackTrace") });
  }
  const passed = cases.filter((c) => c.status === "PASS").length, failed = failures.length, skipped = cases.length - passed - failed;
  return { total: cases.length, passed, failed, skipped, durationMs, status: failed ? "FAIL" : passed ? "PASS" : "INCONCLUSIVE", failures, cases };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node parse-junit.ts <junit.xml>");
    process.exit(2);
  }
  console.log(JSON.stringify(parseJUnitXml(readFileSync(file, "utf-8")), null, 2));
}
export {
  caseIdOf,
  parseJUnitXml,
  parseTrx
};
