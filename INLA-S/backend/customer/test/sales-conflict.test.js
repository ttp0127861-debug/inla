const test = require("node:test");
const assert = require("node:assert");

const dbPath = require.resolve("inla-s-db", { paths: [__dirname + "/.."] });
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    query: async () => ({ rows: [{ status: "active" }] }),
    runWithRequestContext: async () => [{ rows: [] }],
  },
};
const { addSalesRelation } = require("../src/services/sales");
const { mapError } = require("../src/lib/http");

const SALES_MSG = "This sales user is already linked to the customer.";

test("add sales already active -> 409 with sales message", async () => {
  const event = { __principal: { username: "a@x.com", role: "ADMIN", groups: [] } };
  await assert.rejects(addSalesRelation(event, "c1", "s@x.com"), (e) => {
    const res = mapError(e);
    assert.strictEqual(res.statusCode, 409);
    assert.strictEqual(JSON.parse(res.body).error.message, SALES_MSG);
    return true;
  });
});

test("race: one_active_idx violation -> sales message", () => {
  const res = mapError(Object.assign(new Error("dup"), { code: "23505", constraint: "customer_sales_relations_one_active_idx" }));
  assert.strictEqual(res.statusCode, 409);
  assert.strictEqual(JSON.parse(res.body).error.message, SALES_MSG);
});

test("default 23505 still MST", () => {
  const res = mapError(Object.assign(new Error("dup"), { code: "23505" }));
  assert.match(JSON.parse(res.body).error.message, /tax ID/);
});
