const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// validateQaCompleteForQuotation dùng cùng luật QA với PUT (qaLineRules.js), không còn đòi
// «Kết quả đánh giá chất lượng».
let lines;
let qaRows;
db.query = async (text) => {
  if (/FROM quotation_line_items WHERE/.test(text)) return { rows: lines };
  if (/FROM quotation_line_items_qa/.test(text)) return { rows: qaRows };
  throw new Error(`Unexpected query: ${text.slice(0, 80)}`);
};
const { validateQaCompleteForQuotation } = require("../src/services/qaRndLinePayload");
const { qaLineRuleError } = require("../src/services/qaLineRules");

const okRow = (n, layers) => ({
  line_number: n,
  run_burst_standard: "8",
  run_compression_standard: "350",
  run_moisture_resistance: "Không chống thấm",
  run_moisture_resistance_tc: null,
  run_paper_structures: [
    { paperTypes: Array.from({ length: 7 }, (_, i) => (i < layers ? "K" : "")), basisWeights: Array.from({ length: 7 }, (_, i) => (i < layers ? "150" : "")) },
  ],
});

test.beforeEach(() => {
  lines = [
    { line_number: 1, layer_count: 3 },
    { line_number: 2, layer_count: 5 },
  ];
  qaRows = [okRow(1, 3), okRow(2, 5)];
});

test("đủ dữ liệu QA hợp lệ → null (không cần qualityAssessmentResult)", async () => {
  assert.equal(await validateQaCompleteForQuotation("QUO-1"), null);
});

test("dòng 2 có 5 lớp nhưng kết cấu chỉ 3 lớp → 400 nêu dòng, kết cấu, lớp", async () => {
  qaRows = [okRow(1, 3), okRow(2, 3)];
  const res = await validateQaCompleteForQuotation("QUO-1");
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 2 — Kết cấu giấy 1, lớp 4: nhập loại giấy/);
});

test("dữ liệu QA cũ chưa có chống thấm → 400", async () => {
  qaRows = [{ ...okRow(1, 3), run_moisture_resistance: null }, okRow(2, 5)];
  const res = await validateQaCompleteForQuotation("QUO-1");
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 1 — Chọn Chống thấm/);
});

test("qaLineRuleError: 5 kết cấu là tối đa hợp lệ", () => {
  const set = { paperTypes: ["K", "M"], basisWeights: ["1", "2"] };
  const line = {
    lineNumber: 1,
    runBurstStandard: "a",
    runCompressionStandard: "b",
    runMoistureResistance: "Chống thấm mặt ngoài",
    runMoistureResistanceTc: 0.5,
    runPaperStructures: Array.from({ length: 5 }, () => set),
  };
  assert.equal(qaLineRuleError(line, 2), null);
  assert.match(qaLineRuleError({ ...line, runPaperStructures: Array.from({ length: 6 }, () => set) }, 2), /Tối đa 5/);
});
