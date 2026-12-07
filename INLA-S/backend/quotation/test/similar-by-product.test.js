require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");

const db = require("inla-s-db");
let calls;
let categories;
db.query = async (sql, params) => {
  calls.push({ sql, params });
  if (/SELECT DISTINCT s\.box_category/.test(sql)) return { rows: categories.map((c) => ({ box_category: c })) };
  return { rows: [] };
};
const { similarByProduct } = require("../src/services/similar");
const EV = { __principal: { role: "QA", username: "qa@x.com", groups: ["QA"] } };

test("không có box_category: trả [] và không truy vấn tiếp", async () => {
  calls = [];
  categories = [];
  assert.deepEqual(await similarByProduct(EV, { quotation_code: "Q1" }), { quotations: [] });
  assert.equal(calls.length, 1);
});

test("khớp theo box_category của dòng, loại chính nó và nháp, không phụ thuộc quotation_sales_data", async () => {
  calls = [];
  categories = ["carton", "hop"];
  await similarByProduct(EV, { quotation_code: "Q1" });
  const main = calls[1];
  assert.match(main.sql, /EXISTS \(SELECT 1 FROM quotation_line_items_sales ls/);
  assert.match(main.sql, /q\.quotation_code <> \$1/);
  assert.match(main.sql, /workflow_status <> 'draft'/);
  assert.doesNotMatch(main.sql, /quotation_sales_data|box_type/);
  assert.deepEqual(main.params.slice(0, 2), ["Q1", ["carton", "hop"]]);
});

test("EXISTS chống trả trùng báo giá (không JOIN dòng)", async () => {
  calls = [];
  categories = ["carton"];
  await similarByProduct(EV, { quotation_code: "Q1" });
  assert.doesNotMatch(calls[1].sql, /JOIN quotation_line_items_sales/);
});
