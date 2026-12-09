const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// RND-D11 (chuyển từ IT it/tests/rnd/d-files-complete.spec.ts): validateRndCompleteForQuotation —
// R&D thiếu dữ liệu một dòng → 400 «Dòng n — …», dùng cùng luật R&D với PUT (rndLineRules.js).
let lineNumbers;
let rndRows;
db.query = async (text) => {
  if (/SELECT line_number FROM quotation_line_items WHERE/.test(text)) {
    return { rows: lineNumbers.map((line_number) => ({ line_number })) };
  }
  if (/FROM quotation_line_items_rnd_print_plates/.test(text)) return { rows: [] };
  if (/FROM quotation_line_items_rnd/.test(text)) return { rows: rndRows };
  throw new Error(`Unexpected query: ${text.slice(0, 80)}`);
};
const { validateRndCompleteForQuotation } = require("../src/services/qaRndLinePayload");

const okRow = (n) => ({
  line_number: n,
  printing_plate_cost: "0",
  die_cost: "0",
  production_plan: `PA ${n}`,
  pallet_cartons_per_layer: 12,
  pallet_layers: 5,
  pallet_wrap_rounds: 0,
});

test.beforeEach(() => {
  lineNumbers = [1, 2];
  rndRows = [okRow(1), okRow(2)];
});

test("RND-D11 đủ dữ liệu R&D hợp lệ mọi dòng → null", async () => {
  assert.equal(await validateRndCompleteForQuotation("QUO-1"), null);
});

test("RND-D11 R&D thiếu dữ liệu một dòng (dòng 2 chưa có bản ghi) → 400 «Dòng 2 — …»", async () => {
  rndRows = [okRow(1)];
  const res = await validateRndCompleteForQuotation("QUO-1");
  assert.equal(res.statusCode, 400);
  assert.match(JSON.parse(res.body).error.message, /^Dòng 2 — /);
});

test("RND-D11 dòng 2 có bản ghi nhưng thiếu phương án sản xuất → 400 «Dòng 2 — Nhập Phương án sản xuất»", async () => {
  rndRows = [okRow(1), { ...okRow(2), production_plan: null }];
  const res = await validateRndCompleteForQuotation("QUO-1");
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).error.message, "Dòng 2 — Nhập Phương án sản xuất");
});
