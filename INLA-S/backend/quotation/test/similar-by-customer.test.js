const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

let queries;
let snapshotRows;
Object.assign(db, {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/FROM quotation_customer_snapshot WHERE id = \$1/.test(text)) return { rows: snapshotRows };
    return { rows: [] };
  },
});

const { similarByCustomer } = require("../src/services/similar");
const EV = { __principal: { role: "QA", username: "qa@x.com", groups: ["QA"] } };

test("non-draft quotation: resolves customer from snapshot and matches COALESCE", async () => {
  queries = [];
  snapshotRows = [{ source_customer_id: "cust-1" }];
  const out = await similarByCustomer(EV, { customer_id: null, customer_snapshot_id: "snap-1", quotation_code: "Q1" });
  assert.deepEqual(out, { quotations: [] });
  const main = queries[1];
  assert.match(main.text, /COALESCE\(q\.customer_id, qci\.source_customer_id\) = \$1/);
  assert.match(main.text, /workflow_status <> 'draft'/);
  assert.deepEqual(main.params, ["cust-1", "Q1"]);
});

test("draft with customer_id: no snapshot lookup", async () => {
  queries = [];
  await similarByCustomer(EV, { customer_id: "cust-2", quotation_code: "Q2" });
  assert.equal(queries.length, 1);
  assert.equal(queries[0].params[0], "cust-2");
});

test("no customer at all returns [] without querying", async () => {
  queries = [];
  snapshotRows = [];
  const out = await similarByCustomer(EV, { customer_id: null, customer_snapshot_id: "snap-x", quotation_code: "Q3" });
  assert.deepEqual(out, { quotations: [] });
  assert.equal(queries.length, 1);
});
