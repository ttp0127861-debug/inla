const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

let queries;
Object.assign(db, {
  query: async (text, params) => {
    queries.push({ text, params: [...(params || [])] });
    if (/FROM customers WHERE code = \$1/.test(text)) return { rows: [{ id: "cust-1" }] };
    if (/count\(\*\)/.test(text)) return { rows: [{ total: 1 }] };
    if (/customer_sales_relations/.test(text)) return { rows: [{ ok: 1 }] };
    return { rows: [] };
  },
});

const { listQuotationsForCustomer } = require("../src/services/quotations");
const PAGE = { page: 1, pageSize: 20, offset: 0 };
const eventFor = (role) => ({ __principal: { role, username: "u@x.com", groups: [role] } });

// Báo giá đã submit có `customer_id` NULL: phải khớp khách qua snapshot.
for (const role of ["SALES", "ADMIN"]) {
  test(`${role}: customer tab matches submitted quotations through the header snapshot`, async () => {
    queries = [];
    const out = await listQuotationsForCustomer(eventFor(role), "KH-000001", PAGE);
    assert.equal(out.total, 1);
    const count = queries.find((q) => /count\(\*\)/.test(q.text));
    const list = queries.find((q) => /ORDER BY q\.created_at DESC/.test(q.text));
    for (const q of [count, list]) {
      assert.match(q.text, /LEFT JOIN quotation_customer_snapshot qci ON qci\.id = q\.customer_snapshot_id/);
      assert.match(q.text, /COALESCE\(q\.customer_id, qci\.source_customer_id\) = \$1/);
      assert.equal(q.params[0], "cust-1");
    }
    if (role === "SALES") assert.match(count.text, /lower\(q\.sales_owner_username\) = lower\(\$2\)/);
    else assert.match(count.text, /q\.workflow_status <> 'draft'/);
  });
}
