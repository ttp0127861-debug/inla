const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";

let selects;
let rwrCalls;
let rwrResult;
const stub = {
  query: async (text) => {
    if (/FROM workflow_cycles/.test(text)) return { rows: [{ submitted_at: null }] };
    if (/FROM quotation_line_items WHERE/.test(text)) return { rows: selects.dbLines.map((n) => ({ line_number: n })) };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    rwrCalls.push(calls);
    return rwrResult;
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "./references") {
    return { assertCustomerAndContactForSales: async () => ({}), hasActiveSalesRelation: async () => true };
  }
  if (id === "./access") {
    return { SELECT_QUOTATION: "", fetchQuotationRow: async () => ({}), appendReadScopeWhere() {} };
  }
  if (id === "./aggregate") return { buildQuotationDetail: async () => ({ ok: true }) };
  return original.apply(this, arguments);
};
const { updateDraftQuotation } = require("../src/services/quotations");
const { parseDraftSave } = require("../src/services/validation");
Module.prototype.require = original;

const row = { quotation_code: "QUO-260101-001-01", current_cycle_id: "cyc", workflow_status: "draft" };
const parse = (extra = {}, lines) =>
  parseDraftSave({ customerId: C, contactId: K, lineItems: lines, ...extra });

function setup(dbLines, result = [{ rows: [{ quotation_code: "x" }] }]) {
  selects = { dbLines };
  rwrCalls = [];
  rwrResult = result;
}

test("upsert theo lineNumber, giữ sales dòng chưa mở, xóa attachments trước dòng", async () => {
  setup([1, 2, 3]);
  const data = parse({}, [
    { lineNumber: 1, itemName: "A", includesSalesDetail: true },
    { lineNumber: 3, itemName: "C", includesSalesDetail: false },
    { lineNumber: 5, itemName: "E", includesSalesDetail: false },
  ]);
  const res = await updateDraftQuotation({}, row, data);
  assert.deepEqual(res, { ok: true });
  assert.equal(rwrCalls.length, 1);
  const sqls = rwrCalls[0];
  const find = (re, pred = () => true) => sqls.findIndex((c) => re.test(c.text) && pred(c));
  const line = (n) => (c) => c.params[1] === n;

  assert.ok(find(/^\s*UPDATE quotation_line_items SET/, line(1)) >= 0);
  assert.ok(find(/INSERT INTO quotation_line_items_sales/, line(1)) >= 0);
  assert.ok(find(/^\s*UPDATE quotation_line_items SET/, line(3)) >= 0);
  assert.equal(find(/quotation_line_items_sales/, line(3)), -1);
  assert.ok(find(/INSERT INTO quotation_line_items \(/, line(5)) >= 0);
  assert.equal(find(/INSERT INTO quotation_line_items_sales \(quotation_code, line_number, /, line(5)), -1);

  const att = find(/DELETE FROM quotation_attachments/, line(2));
  const del = find(/DELETE FROM quotation_line_items WHERE/, line(2));
  assert.ok(att >= 0 && del > att);
  for (const c of sqls) {
    if (/DELETE FROM quotation_line_items\b/.test(c.text)) assert.match(c.text, /line_number/);
  }
});

test("UPDATE quotations ghi customer_code, customer_name, contact_full_name", async () => {
  setup([]);
  await updateDraftQuotation({}, row, parse({}, []));
  const q = rwrCalls[0][0].text;
  assert.match(q, /customer_code = c\.code/);
  assert.match(q, /customer_name = c\.name/);
  assert.match(q, /contact_full_name = cc\.full_name/);
});

test("Lưu nháp không ghi quotation_sales_data, kể cả khi body còn gửi field header cũ (đã bỏ, migration 049)", async () => {
  setup([]);
  await updateDraftQuotation({}, row, parse({ salesNote: "x", deliveryLocation: "HN", printingDescription: null }, []));
  assert.ok(!rwrCalls[0].some((c) => /quotation_sales_data/.test(c.text)));
});

test("nháp đã submit → 409, không ghi", async () => {
  setup([]);
  const res = await updateDraftQuotation({}, { ...row, workflow_status: "qa_rnd_review" }, parse({}, []));
  assert.equal(res.statusCode, 409);
  assert.equal(rwrCalls.length, 0);
});

test("UPDATE quotations trả 0 row → 409", async () => {
  setup([], [{ rows: [] }]);
  const res = await updateDraftQuotation({}, row, parse({}, []));
  assert.equal(res.statusCode, 409);
});

test("attachments: INSERT sync đứng sau INSERT dòng; dòng bị xóa không sinh câu sync", async () => {
  setup([1, 2]);
  const data = parse({}, [
    { lineNumber: 5, includesSalesDetail: false, attachments: [{ fileName: "a.png", mimeType: "image/png", size: 5 }] },
  ]);
  await updateDraftQuotation({ __principal: { username: "u@x.vn", role: "SALES" } }, row, data);
  const sqls = rwrCalls[0];
  const lineIns = sqls.findIndex((c) => /INSERT INTO quotation_line_items \(/.test(c.text) && c.params[1] === 5);
  const attIns = sqls.findIndex((c) => /INSERT INTO quotation_attachments/.test(c.text));
  assert.ok(lineIns >= 0 && attIns > lineIns);
  assert.equal(sqls.filter((c) => /quotation_attachments/.test(c.text) && c.params[1] !== 5 && !/DELETE/.test(c.text)).length, 0);
});

test("mọi câu ghi trong batch lưu nháp đều chặn theo workflow_status = draft", async () => {
  setup([1, 2]);
  const data = parse({}, [
    { lineNumber: 1, itemName: "A", includesSalesDetail: true, attachments: [{ fileName: "a.png", mimeType: "image/png", size: 1 }] },
    { lineNumber: 3, itemName: "C", includesSalesDetail: true },
  ]);
  await updateDraftQuotation({}, row, data);
  const writes = rwrCalls[0].filter((c) => /^\s*(INSERT|UPDATE|DELETE)/.test(c.text));
  assert.ok(writes.length > 5);
  for (const c of writes) {
    if (/UPDATE quotations SET|UPDATE workflow_cycles/.test(c.text)) continue;
    assert.match(c.text, /workflow_status = 'draft'::workflow_status_enum/, c.text);
  }
});
