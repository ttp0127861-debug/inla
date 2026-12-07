const test = require("node:test");
const assert = require("node:assert/strict");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";

let relationRows;
let queries;
const stub = {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/FROM customer_sales_relations/.test(text)) return { rows: relationRows };
    if (/FROM customers WHERE id = \$1/.test(text)) return { rows: [{ id: C, status: 1 }] };
    if (/is_primary = true/.test(text)) return { rows: [{ "?column?": 1 }] };
    if (/FROM customer_contacts WHERE id = \$1/.test(text)) return { rows: [{ id: K, customer_id: C, status: 1 }] };
    return { rows: [] };
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);
const { assertCustomerAndContactForSales } = require("../src/services/references");

const event = {
  requestContext: {
    authorizer: { jwt: { claims: { username: "sales.user@example.com", sub: "u-1", "cognito:groups": ["SALES"] } } },
  },
};

test("tạo/lưu nháp: khách không gán cho Sales → 400 CUSTOMER_NOT_ASSIGNED, message giữ câu cũ", async () => {
  queries = [];
  relationRows = [];
  const res = await assertCustomerAndContactForSales(event, C, K);
  assert.equal(res.response.statusCode, 400);
  const { error } = JSON.parse(res.response.body);
  assert.equal(error.code, "CUSTOMER_NOT_ASSIGNED");
  assert.equal(error.message, "Customer not found or not assigned to you.");
  const rel = queries.find((q) => /customer_sales_relations/.test(q.text));
  assert.deepEqual(rel.params, [C, "sales.user@example.com"]);
});

test("tạo/lưu nháp: quan hệ còn hiệu lực → qua, trả khách", async () => {
  queries = [];
  relationRows = [{ "?column?": 1 }];
  const res = await assertCustomerAndContactForSales(event, C, K);
  assert.equal(res.response, undefined);
  assert.equal(res.customer.id, C);
});
