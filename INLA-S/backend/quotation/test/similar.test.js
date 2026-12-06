require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");

const db = require("inla-s-db");
const calls = [];
db.query = async (sql, params) => {
  calls.push({ sql, params });
  if (/FROM quotation_sales_data WHERE/.test(sql)) return { rows: [{ box_type: "carton", material: "" }] };
  return { rows: [] };
};
const { similarByProduct, similarByCustomer } = require("../src/services/similar");

const row = { quotation_code: "QUO-1", customer_id: "c1", current_cycle_id: "cy1" };
const ev = (role) => ({ __principal: { role, username: "Sales.A@x.com", groups: [role] } });
const OWNER = "lower(q.sales_owner_username) = lower($";
const DRAFT = "q.workflow_status <> 'draft'::workflow_status_enum";

for (const [name, fn] of [["product", similarByProduct], ["customer", similarByCustomer]]) {
  test(`similar-by-${name}: SALES chỉ thấy báo giá của mình, không có nháp`, async () => {
    calls.length = 0;
    await fn(ev("SALES"), row);
    const last = calls[calls.length - 1];
    assert.ok(last.sql.includes(OWNER));
    assert.ok(last.sql.includes(DRAFT));
    assert.ok(last.params.includes("Sales.A@x.com"));
  });
  test(`similar-by-${name}: QA/ADMIN thấy mọi báo giá non-draft`, async () => {
    for (const role of ["QA", "ADMIN"]) {
      calls.length = 0;
      await fn(ev(role), row);
      const last = calls[calls.length - 1];
      assert.ok(!last.sql.includes(OWNER));
      assert.ok(last.sql.includes(DRAFT));
    }
  });
}
