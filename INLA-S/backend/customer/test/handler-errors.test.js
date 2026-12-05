const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

// Lỗi ném ra từ handler async phải được index.js bắt (return await), không thoát khỏi Lambda
// (thoát ra → API Gateway trả {"message":"Internal Server Error"}).
let queryImpl;
const dbPath = require.resolve("inla-s-db", { paths: [path.join(__dirname, "..")] });
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    isDatabaseConfigured: () => true,
    query: (...args) => queryImpl(...args),
    runWithRequestContext: async () => [{ rows: [] }],
  },
};
const cognitoPath = require.resolve("../src/lib/cognito");
require.cache[cognitoPath] = {
  id: cognitoPath, filename: cognitoPath, loaded: true,
  exports: { assertActiveSalesUser: async () => {} },
};
const { handler } = require("../src/index");

const CUSTOMER = { id: "11111111-1111-4111-8111-111111111111", code: "KH-000001", status: 1 };

function addSalesEvent(body) {
  return {
    routeKey: "POST /customers/{code}/sales",
    pathParameters: { code: CUSTOMER.code },
    body: JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { username: "admin@x.com", "cognito:groups": ["ADMIN"] } } } },
    __principal: { username: "admin@x.com", role: "ADMIN", groups: ["ADMIN"] },
  };
}

test("POST sales: quan hệ đã active → 409 JSON, không ném ra khỏi handler", async () => {
  queryImpl = async (text) =>
    /customer_sales_relations/.test(text) ? { rows: [{ status: "active" }] } : { rows: [CUSTOMER] };
  const res = await handler(addSalesEvent({ salesUsername: "s@x.com" }));
  assert.strictEqual(res.statusCode, 409);
  assert.strictEqual(JSON.parse(res.body).error.code, "CONFLICT");
});

test("POST sales: salesUsername sai → 400 JSON", async () => {
  queryImpl = async () => ({ rows: [CUSTOMER] });
  const res = await handler(addSalesEvent({ salesUsername: "khong-phai-email" }));
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
});

test("lỗi không lường trước → 500 JSON INTERNAL_ERROR", async () => {
  queryImpl = async () => {
    throw new Error("db down");
  };
  const original = console.error;
  console.error = () => {};
  try {
    const res = await handler(addSalesEvent({ salesUsername: "s@x.com" }));
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(JSON.parse(res.body).error.code, "INTERNAL_ERROR");
  } finally {
    console.error = original;
  }
});
