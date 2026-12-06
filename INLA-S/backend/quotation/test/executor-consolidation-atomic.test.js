const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

let dbLines;
let rwrCalls;
const stub = {
  query: async (text) => {
    if (/FROM quotation_line_items WHERE/.test(text)) return { rows: dbLines.map((n) => ({ line_number: n })) };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    rwrCalls.push(calls);
    return calls.map(() => ({ rowCount: 1 }));
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "./access") return { fetchQuotationRow: async () => ({}) };
  if (id === "./aggregate") return { buildQuotationDetail: async () => ({ ok: true }) };
  if (id === "./rolePayloadGate") return { assertRolePayloadEditable: async () => null };
  return original.apply(this, arguments);
};
const { updateExecutorConsolidation } = require("../src/services/payloads");
Module.prototype.require = original;

const row = { quotation_code: "QUO-260101-001-01", current_cycle_id: "cyc" };

test("lineNumber sai: 400, không ghi gì (header không commit)", async () => {
  dbLines = [1, 2];
  rwrCalls = [];
  const res = await updateExecutorConsolidation({}, row, {
    finalQuotationValue: 5,
    lineItems: [{ lineNumber: 1, unitPrice: 1 }, { lineNumber: 9, unitPrice: 2 }],
  });
  assert.equal(res.statusCode, 400);
  assert.equal(rwrCalls.length, 0);
});

test("hợp lệ: header và patch trong đúng một transaction", async () => {
  dbLines = [1, 2];
  rwrCalls = [];
  const res = await updateExecutorConsolidation({}, row, {
    lineItems: [{ lineNumber: 1, unitPrice: 1 }, { lineNumber: 2, unitPrice: 2 }],
  });
  assert.deepEqual(res, { ok: true });
  assert.equal(rwrCalls.length, 1);
  assert.equal(rwrCalls[0].length, 3);
});

test("không có lineItems: chỉ query header", async () => {
  dbLines = [1];
  rwrCalls = [];
  await updateExecutorConsolidation({}, row, { vatRate: 8 });
  assert.equal(rwrCalls.length, 1);
  assert.equal(rwrCalls[0].length, 1);
});
