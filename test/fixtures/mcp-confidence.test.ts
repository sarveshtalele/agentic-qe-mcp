// CASE_ID: TC-AQE-001, TC-AQE-002, TC-AQE-003, TC-AQE-004
// Generated through agentic-qe-mcp for the agentic-qe plugin: the verdict rule and citation reader of hooks/src/confidence.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCite, verdictFor } from "../../hooks/src/confidence.ts";

test("tc_aqe_001_total_100_is_approved_and_99_is_not", () => {
  assert.equal(verdictFor(100), "APPROVED");
  assert.equal(verdictFor(99), "REVISE");
});

test("tc_aqe_002_threshold_70_is_revise_and_69_is_reject", () => {
  assert.equal(verdictFor(70), "REVISE");
  assert.equal(verdictFor(69), "REJECT");
});

test("tc_aqe_003_parse_cite_reads_line_and_range", () => {
  assert.deepEqual(parseCite("src/a.ts:12"), { file: "src/a.ts", line: 12 });
  assert.deepEqual(parseCite("src/a.ts:12-20"), { file: "src/a.ts", line: 12 });
});

test("tc_aqe_004_parse_cite_refuses_non_citations", () => {
  assert.equal(parseCite("src/a.ts"), null);
  assert.equal(parseCite("src/a.ts:abc"), null);
  assert.equal(parseCite(":12"), null);
});
