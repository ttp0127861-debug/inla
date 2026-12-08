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
const { getResubmitReport, getBusinessReport } = require("../src/services/reports");

const FILTERS = { fromDate: "2026-11-01", toDate: "2026-12-31" };

function eventFor(role, username = "sales.a@example.com") {
  return { __principal: { role, username, groups: [role] } };
}

function run(role, summaryRow, seriesRows = []) {
  calls.length = 0;
  replies = [{ rows: [summaryRow] }, { rows: seriesRows }];
  return getResubmitReport(eventFor(role), FILTERS);
}

const EMPTY = { submitted_quotations: 0, quotations_with_resubmit: 0, avg_cycles_per_quotation: null };

test("RPT-04 kỳ báo cáo theo ngày gửi vòng, không theo ngày tạo báo giá", async () => {
  const report = await run("DIRECTOR", EMPTY);
  assert.equal(report.periodAnchor, "cycleSubmittedAt");
  for (const { sql, params } of calls) {
    assert.doesNotMatch(sql, /q\.created_at/);
    assert.match(sql, /wc\.submitted_at >= \$1::date/);
    assert.match(sql, /wc\.submitted_at < \(\$2::date \+ interval '1 day'\)/);
    assert.match(sql, /q\.workflow_status <> 'draft'::workflow_status_enum/);
    assert.deepEqual(params, ["2026-11-01", "2026-12-31"]);
  }
});

test("RPT-04 SALES chỉ đếm báo giá mình phụ trách", async () => {
  await run("SALES", EMPTY);
  for (const { sql, params } of calls) {
    assert.match(sql, /lower\(q\.sales_owner_username\) = lower\(\$3\)/);
    assert.deepEqual(params, ["2026-11-01", "2026-12-31", "sales.a@example.com"]);
  }
});

test("RPT-04 tổng: số vòng trung bình = số vòng gửi trong kỳ / số báo giá đã gửi", async () => {
  const report = await run(
    "DIRECTOR",
    { submitted_quotations: 4, quotations_with_resubmit: 1, avg_cycles_per_quotation: 1.25 },
    [{ month: "2026-12", submitted_quotations: 4, quotations_with_resubmit: 1, resubmit_rate: 0.25 }]
  );
  assert.match(calls[0].sql, /count\(\*\)::float8 \/ count\(DISTINCT quotation_code\)/);
  assert.deepEqual(
    {
      submittedQuotations: report.submittedQuotations,
      quotationsWithResubmit: report.quotationsWithResubmit,
      avgResubmitRate: report.avgResubmitRate,
      avgCyclesPerQuotation: report.avgCyclesPerQuotation,
    },
    { submittedQuotations: 4, quotationsWithResubmit: 1, avgResubmitRate: 0.25, avgCyclesPerQuotation: 1.25 }
  );
  assert.deepEqual(report.monthlySeries, [
    { month: "2026-12", submittedQuotations: 4, quotationsWithResubmit: 1, resubmitRate: 0.25 },
  ]);
});

test("RPT-04 không có vòng gửi trong kỳ: tỷ lệ null", async () => {
  const report = await run("DIRECTOR", EMPTY);
  assert.equal(report.avgResubmitRate, null);
  assert.equal(report.avgCyclesPerQuotation, null);
  assert.deepEqual(report.monthlySeries, []);
});

test("RPT-02 vẫn lọc theo ngày tạo báo giá", async () => {
  calls.length = 0;
  replies = [{ rows: [] }, { rows: [{ sku_won: 0, sku_lost: 0 }] }];
  const report = await getBusinessReport(eventFor("DIRECTOR"), FILTERS);
  assert.equal(report.periodAnchor, "quotationCreatedAt");
  assert.match(calls[0].sql, /q\.created_at >= \$1::date/);
});
