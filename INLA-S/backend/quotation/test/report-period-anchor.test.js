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
const { getOperationsReport, getBusinessReport, getDepartmentsReport } = require("../src/services/reports");

const FILTERS = { fromDate: "2026-11-01", toDate: "2026-11-30" };

function eventFor(role, username = "sales.a@example.com") {
  return { __principal: { role, username, groups: [role] } };
}

test("RPT-01 giữ mốc ngày tạo báo giá", async () => {
  calls.length = 0;
  replies = [{ rows: [] }];
  const report = await getOperationsReport(eventFor("DIRECTOR"), FILTERS);
  assert.equal(report.periodAnchor, "quotationCreatedAt");
  assert.match(calls[0].sql, /q\.created_at >= \$1::date/);
});

test("RPT-02 lọc theo ngày Sales chốt (sự kiện close mới nhất), không theo ngày tạo", async () => {
  calls.length = 0;
  replies = [{ rows: [] }, { rows: [{ sku_won: 0, sku_lost: 0 }] }];
  const report = await getBusinessReport(eventFor("DIRECTOR"), FILTERS);
  assert.equal(report.periodAnchor, "quotationClosedAt");
  for (const { sql, params } of calls) {
    assert.doesNotMatch(sql, /q\.created_at/);
    assert.match(sql, /max\(ev\.action_at\) AS closed_at/);
    assert.match(sql, /ev\.action_type = 'close'::workflow_action_type_enum/);
    assert.match(sql, /c\.closed_at >= \$1::date/);
    assert.match(sql, /c\.closed_at < \(\$2::date \+ interval '1 day'\)/);
    assert.deepEqual(params, ["2026-11-01", "2026-11-30"]);
  }
});

test("RPT-02 SALES: lọc ngày chốt và chỉ báo giá mình phụ trách", async () => {
  calls.length = 0;
  replies = [{ rows: [] }, { rows: [{ sku_won: 0, sku_lost: 0 }] }];
  await getBusinessReport(eventFor("SALES"), FILTERS);
  for (const { sql, params } of calls) {
    assert.match(sql, /lower\(q\.sales_owner_username\) = lower\(\$3\)/);
    assert.deepEqual(params, ["2026-11-01", "2026-11-30", "sales.a@example.com"]);
  }
});

test("RPT-03 chỉ lọc task hoàn thành trong kỳ, không theo ngày tạo báo giá", async () => {
  calls.length = 0;
  replies = [{ rows: [] }];
  const report = await getDepartmentsReport(eventFor("DIRECTOR"), { ...FILTERS, department: "qa_rnd_review" });
  assert.equal(report.periodAnchor, "taskCompletedAt");
  const { sql, params } = calls[0];
  assert.doesNotMatch(sql, /q\.created_at/);
  assert.match(sql, /t\.completed_at >= \$1::date/);
  assert.match(sql, /t\.completed_at < \(\$2::date \+ interval '1 day'\)/);
  assert.match(sql, /t\.task_type = \$3::task_type_enum\s*\)/);
  assert.match(sql, /t\.task_type = \$4::task_type_enum/);
  assert.deepEqual(params, ["2026-11-01", "2026-11-30", "qa_rnd_review", "qa_rnd_review"]);
});
