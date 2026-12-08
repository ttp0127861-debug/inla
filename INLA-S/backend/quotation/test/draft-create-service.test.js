const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";
const CODE = "QUO-260101-123-01";

let queries;
let rwrCalls;
let relationOk;
/** Kết quả lần lượt cho SELECT theo client_request_id. */
let existingRows;
let txError;
const stub = {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/next_quotation_code/.test(text)) return { rows: [{ code: CODE }] };
    if (/WHERE client_request_id = \$1/.test(text)) return { rows: existingRows.shift() ?? [] };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    rwrCalls.push(calls);
    if (txError) throw txError;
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
    return { SELECT_QUOTATION: "", fetchQuotationRow: async (code) => ({ code }), appendReadScopeWhere() {} };
  }
  if (id === "./aggregate") return { buildQuotationDetail: async (row) => ({ ok: true, code: row?.code }) };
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
  existingRows = [];
  txError = null;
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
  assert.deepEqual(res, { ok: true, code: CODE });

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
    assert.doesNotMatch(c.text, /quotation_accounting_data|quotation_workflow_events|quotation_development_minutes|quotation_executor_intake/);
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

const REQ = "33333333-3333-4333-8333-333333333333";
const OTHER_CODE = "QUO-260101-123-02";
const withReq = () => parseDraftSave({ customerId: C, contactId: K, lineItems: [], clientRequestId: REQ });

test("clientRequestId: parse UUID (chữ thường), bỏ trống được, sai định dạng → 400", () => {
  const base = { customerId: C, contactId: K, lineItems: [] };
  assert.equal(parseDraftSave({ ...base, clientRequestId: REQ.toUpperCase() }).clientRequestId, REQ);
  assert.equal(parseDraftSave(base).clientRequestId, undefined);
  assert.throws(() => parseDraftSave({ ...base, clientRequestId: "abc" }), /clientRequestId/);
});

test("tạo nháp kèm clientRequestId: ghi vào quotations.client_request_id", async () => {
  setup();
  await createDraftQuotation(event, withReq());
  const insert = rwrCalls[0].find((c) => /INSERT INTO quotations \(/.test(c.text));
  assert.match(insert.text, /client_request_id/);
  assert.equal(insert.params[4], REQ);
});

test("gửi lại cùng clientRequestId → trả nháp đã tạo, không sinh mã, không ghi DB", async () => {
  setup();
  existingRows = [[{ quotation_code: OTHER_CODE, sales_owner_username: "Sales.User@example.com" }]];
  assert.deepEqual(await createDraftQuotation(event, withReq()), { ok: true, code: OTHER_CODE });
  assert.ok(!queries.some((q) => /next_quotation_code/.test(q.text)));
  assert.equal(rwrCalls.length, 0);
});

test("clientRequestId đã thuộc nháp của Sales khác → 409, không tạo", async () => {
  setup();
  existingRows = [[{ quotation_code: OTHER_CODE, sales_owner_username: "other@example.com" }]];
  assert.equal((await createDraftQuotation(event, withReq())).statusCode, 409);
  assert.equal(rwrCalls.length, 0);
});

test("hai POST cùng clientRequestId song song: bản sau đụng index unique → trả nháp của bản trước", async () => {
  setup();
  existingRows = [[], [{ quotation_code: OTHER_CODE, sales_owner_username: "sales.user@example.com" }]];
  txError = Object.assign(new Error("duplicate key"), { code: "23505", constraint: "quotations_client_request_id_key" });
  assert.deepEqual(await createDraftQuotation(event, withReq()), { ok: true, code: OTHER_CODE });
});

test("lỗi unique khác (không phải client_request_id) vẫn ném ra", async () => {
  setup();
  txError = Object.assign(new Error("duplicate key"), { code: "23505", constraint: "quotations_pkey" });
  await assert.rejects(createDraftQuotation(event, withReq()), /duplicate key/);
});

test("tạo nháp mở task «Soạn nháp» (061) in_progress, không SLA, sau khi gắn cycle", async () => {
  setup();
  const data = parseDraftSave({ customerId: C, contactId: K, lineItems: [{ lineNumber: 1, includesSalesDetail: false }] });
  await createDraftQuotation(event, data);
  const sqls = rwrCalls[0];
  const linkIdx = sqls.findIndex((c) => /UPDATE quotations SET current_cycle_id/.test(c.text));
  const taskIdx = sqls.findIndex((c) => /INSERT INTO quotation_tasks/.test(c.text));
  assert.ok(taskIdx > linkIdx && linkIdx >= 0);
  const task = sqls[taskIdx];
  assert.match(task.text, /'sales_draft'::task_type_enum/);
  assert.match(task.text, /'in_progress'::task_status_enum/);
  assert.match(task.text, /cycle_number = 1/);
  assert.doesNotMatch(task.text, /sla_deadline_at|sla_duration_hours|sla_task_hours/);
  assert.deepEqual(task.params, [CODE]);
  assert.equal(sqls.filter((c) => /INSERT INTO quotation_tasks/.test(c.text)).length, 1);
});
