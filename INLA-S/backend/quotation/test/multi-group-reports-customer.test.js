require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("inla-s-db");

// Người không có quan hệ Sales với khách: mọi truy vấn quan hệ trả rỗng.
const calls = [];
db.query = async (sql, params) => {
  calls.push({ sql, params: [...(params || [])] });
  if (/FROM customers WHERE code/.test(sql)) return { rows: [{ id: "c1" }] };
  if (/count\(\*\)::int AS total/.test(sql)) return { rows: [{ total: 0 }] };
  return { rows: [] };
};

const reports = require("../src/handlers/reports");
const { listQuotationsForCustomer } = require("../src/services/quotations");

function eventFor(groups) {
  return {
    requestContext: { authorizer: { jwt: { claims: { "cognito:groups": groups } } } },
    __principal: { role: groups[0], username: "owner@example.com", groups },
  };
}

test("departments: SALES + ACCOUNTING → 200; chỉ SALES hoặc SALES + QA → 403", async () => {
  assert.equal((await reports.departments(eventFor(["SALES", "ACCOUNTING"]))).statusCode, 200);
  assert.equal((await reports.departments(eventFor(["SALES"]))).statusCode, 403);
  assert.equal((await reports.departments(eventFor(["SALES", "QA"]))).statusCode, 403);
});

test("báo giá của khách không được gán: SALES + ACCOUNTING xem được, không có nháp của Sales khác", async () => {
  calls.length = 0;
  const result = await listQuotationsForCustomer(eventFor(["SALES", "ACCOUNTING"]), "KH-000001", {
    page: 1,
    pageSize: 50,
    offset: 0,
  });
  assert.equal(result.statusCode, undefined);
  assert.deepEqual(result.quotations, []);
  const count = calls.find((call) => /count\(\*\)::int AS total/.test(call.sql));
  assert.match(
    count.sql,
    /\(q\.workflow_status <> 'draft'::workflow_status_enum OR lower\(q\.sales_owner_username\) = lower\(\$2\)\)/
  );
  assert.deepEqual(count.params, ["c1", "owner@example.com"]);
});

test("báo giá của khách không được gán: chỉ SALES → 404", async () => {
  const result = await listQuotationsForCustomer(eventFor(["SALES"]), "KH-000001", {
    page: 1,
    pageSize: 50,
    offset: 0,
  });
  assert.equal(result.statusCode, 404);
});
