require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("inla-s-db");

const calls = [];
let replies = [];
db.query = async (sql, params) => {
  calls.push({ sql, params });
  return replies.shift();
};
const { getBusinessReport } = require("../src/services/reports");

const FILTERS = { fromDate: "2026-11-01", toDate: "2026-11-30" };

function eventFor(role, username = "sales.a@example.com") {
  return { __principal: { role, username, groups: [role] } };
}

function run(role, quotationRows, skuRow) {
  calls.length = 0;
  replies = [{ rows: quotationRows }, { rows: [skuRow] }];
  return getBusinessReport(eventFor(role), FILTERS);
}

test("RPT-02 tính tỷ lệ thắng theo SKU, giữ số báo giá", async () => {
  const report = await run(
    "DIRECTOR",
    [
      { business_outcome: "won", count: 2 },
      { business_outcome: "lost", count: 1 },
    ],
    { sku_won: 3, sku_lost: 5 }
  );
  assert.deepEqual(
    { sent: report.sent, won: report.won, lost: report.lost, winRate: report.winRate },
    { sent: 3, won: 2, lost: 1, winRate: 2 / 3 }
  );
  assert.equal(report.skuWon, 3);
  assert.equal(report.skuLost, 5);
  assert.equal(report.skuSent, 8);
  assert.equal(report.skuWinRate, 3 / 8);
});

test("RPT-02 SQL theo SKU: chỉ SKU có kết quả Sales, bỏ SKU EXECUTOR từ chối, cùng phạm vi báo giá closed", async () => {
  await run("DIRECTOR", [], { sku_won: 0, sku_lost: 0 });
  const sku = calls[1].sql;
  assert.match(sku, /JOIN quotation_line_execution e ON e\.quotation_code = q\.quotation_code/);
  assert.match(sku, /e\.sales_won IS NOT NULL/);
  assert.match(sku, /e\.executor_rejected = false/);
  assert.match(sku, /q\.workflow_status = 'closed'::workflow_status_enum/);
  assert.match(sku, /q\.business_outcome IN \('won'::business_outcome_enum, 'lost'::business_outcome_enum\)/);
  assert.match(sku, /q\.workflow_status <> 'draft'::workflow_status_enum/);
  assert.deepEqual(calls[1].params, calls[0].params);
});

test("RPT-02 SALES: số theo SKU chỉ lấy báo giá mình phụ trách", async () => {
  await run("SALES", [], { sku_won: 0, sku_lost: 0 });
  assert.match(calls[1].sql, /lower\(q\.sales_owner_username\) = lower\(\$3\)/);
  assert.deepEqual(calls[1].params, ["2026-11-01", "2026-11-30", "sales.a@example.com"]);
});

test("RPT-02 không có SKU chốt → skuWinRate null", async () => {
  const report = await run("ADMIN", [{ business_outcome: "won", count: 1 }], { sku_won: 0, sku_lost: 0 });
  assert.equal(report.skuSent, 0);
  assert.equal(report.skuWinRate, null);
  assert.equal(report.winRate, 1);
});
