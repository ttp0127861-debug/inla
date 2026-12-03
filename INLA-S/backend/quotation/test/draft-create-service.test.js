const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";
const CODE = "QUO-260101-123-01";

let queries;
let rwrCalls;
let relationOk;
const stub = {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/next_quotation_code/.test(text)) return { rows: [{ code: CODE }] };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    rwrCalls.push(calls);
    return [];
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "./references") {
    return {
      assertCustomerAndContactForSales: async () =>
        relationOk ? {} : { response: { statusCode: 400, body: "{}" } },
      hasActiveSalesRelation: async () => true,
    };
  }
  if (id === "./access") {
    return { SELECT_QUOTATION: "", fetchQuotationRow: async () => ({}), appendReadScopeWhere() {} };
  }
  if (id === "./aggregate") return { buildQuotationDetail: async () => ({ ok: true }) };
  return original.apply(this, arguments);
};
const { createDraftQuotation } = require("../src/services/quotations");
const { parseDraftSave } = require("../src/services/validation");
Module.prototype.require = original;

const event = {
  requestContext: {
    authorizer: {
      jwt: { claims: { username: "sales.user@example.com", sub: "u-123", "cognito:groups": ["SALES"] } },
    },
  },
};

function setup(ok = true) {
  queries = [];
  rwrCalls = [];
  relationOk = ok;
}

test("tạo nháp: đúng thứ tự câu lệnh, cùng một code, không ghi accounting/workflow events", async () => {
  setup();
  const data = parseDraftSave({
    customerId: C,
    contactId: K,
    lineItems: [
      {
        lineNumber: 1,
        itemName: "A",
        includesSalesDetail: true,
        attachments: [{ fileName: "a.png", mimeType: "image/png", size: 10 }],
      },
      { lineNumber: 2, includesSalesDetail: false },
    ],
  });
  const res = await createDraftQuotation(event, data);
  assert.deepEqual(res, { ok: true });

  const next = queries.find((q) => /next_quotation_code/.test(q.text));
  assert.deepEqual(next.params, ["sales.user@example.com", "u-123"]);

  assert.equal(rwrCalls.length, 1);
  const sqls = rwrCalls[0];
  const idx = (re, pred = () => true) => sqls.findIndex((c) => re.test(c.text) && pred(c));
  const order = [
    idx(/INSERT INTO quotations \(/),
    idx(/INSERT INTO workflow_cycles/),
    idx(/UPDATE quotations SET current_cycle_id/),
    idx(/INSERT INTO quotation_sales_data/),
    idx(/INSERT INTO quotation_development_minutes/),
    idx(/INSERT INTO quotation_executor_intake/),
    idx(/INSERT INTO quotation_executor_consolidation/),
    idx(/INSERT INTO quotation_line_items \(/, (c) => c.params[1] === 1),
    idx(/INSERT INTO quotation_line_items_sales/, (c) => c.params[1] === 1),
    idx(/INSERT INTO quotation_line_items \(/, (c) => c.params[1] === 2),
    idx(/INSERT INTO quotation_line_items_sales/, (c) => c.params[1] === 2),
    idx(/INSERT INTO quotation_attachments/),
  ];
  assert.ok(order.every((n) => n >= 0), `thiếu câu lệnh: ${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));

  for (const c of sqls) {
    assert.doesNotMatch(c.text, /quotation_accounting_data|quotation_workflow_events/);
    assert.equal(c.params[0], CODE);
  }
});

test("SALES không có quan hệ với khách → 400, không gọi next_quotation_code", async () => {
  setup(false);
  const data = parseDraftSave({ customerId: C, contactId: K, lineItems: [] });
  const res = await createDraftQuotation(event, data);
  assert.equal(res.statusCode, 400);
  assert.equal(queries.length, 0);
  assert.equal(rwrCalls.length, 0);
});

test("nháp dòng thiếu field vẫn parse được", () => {
  const data = parseDraftSave({ customerId: C, contactId: K, lineItems: [{ lineNumber: 1 }] });
  assert.equal(data.lineItems.length, 1);
});
