const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");
const path = require("path");

const CODE = "QUO-260101-123-001";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";

let queries;
let txnCalls;
let cycleRow;
let lineRows;
let lineValidator;
let custErr;
let statusRows;
let txError;
let headerRow;

const stub = {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/FROM workflow_cycles WHERE id = \$1/.test(text)) return { rows: cycleRow ? [cycleRow] : [] };
    if (/FROM quotation_revisions/.test(text)) return { rows: [{ n: 1 }] };
    if (/FROM quotation_sales_data/.test(text)) return { rows: headerRow ? [headerRow] : [] };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    txnCalls.push(calls);
    if (txError) throw txError;
    return calls.map(({ text }) => {
      if (/quotation_customer_images/.test(text)) return { command: "SELECT", rows: statusRows };
      return { command: /^\s*UPDATE/.test(text) ? "UPDATE" : "INSERT", rows: [] };
    });
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);

const realLineItems = require("../src/services/lineItems");
const srcServices = path.join(__dirname, "../src/services");
const overrides = {
  [path.join(srcServices, "references.js")]: {
    validateSubmitCustomerContact: async (customerId, contactId) => {
      queries.push({ text: "validateSubmitCustomerContact", params: [customerId, contactId] });
      return custErr;
    },
    assertCustomerAndContactForSales: async () => ({}),
    hasActiveSalesRelation: async () => true,
  },
  [path.join(srcServices, "lineItems.js")]: {
    ...realLineItems,
    fetchLineItemRows: async () => lineRows,
    validateLineItemsForSubmit: (rows) => lineValidator(rows),
  },
  [path.join(srcServices, "aggregate.js")]: {
    buildQuotationDetail: async (row) => ({ ok: true, code: row?.quotation_code, quotation: {} }),
  },
  [path.join(srcServices, "access.js")]: {
    SELECT_QUOTATION: "",
    appendReadScopeWhere() {},
    fetchQuotationRow: async (code) => ({ quotation_code: code, workflow_status: "qa_rnd_review" }),
    loadQuotationForSalesOwner: async () => ({ row: draftRow() }),
  },
};
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  let resolved;
  try {
    resolved = Module._resolveFilename(id, this);
  } catch {
    resolved = null;
  }
  if (resolved && Object.prototype.hasOwnProperty.call(overrides, resolved)) return overrides[resolved];
  return original.apply(this, arguments);
};
const { submitQuotation } = require("../src/services/submit");
const { handler } = require("../src/index");
Module.prototype.require = original;

const event = {
  requestContext: {
    authorizer: {
      jwt: { claims: { username: "sales.user@example.com", sub: "u-123", "cognito:groups": ["SALES"] } },
    },
  },
};

function draftRow(extra = {}) {
  return {
    quotation_code: CODE,
    workflow_status: "draft",
    current_cycle_id: CYCLE,
    customer_id: C,
    contact_id: K,
    ...extra,
  };
}

function setup() {
  queries = [];
  txnCalls = [];
  cycleRow = { id: CYCLE, cycle_type: "new", submitted_at: null };
  lineRows = [{ line_number: 1 }];
  lineValidator = () => null;
  custErr = null;
  statusRows = [{ quotation_code: CODE }];
  txError = null;
  headerRow = null;
}

function errorOf(res) {
  return JSON.parse(res.body).error;
}

test("submit draft hợp lệ → trả detail, ghi đủ câu lệnh trong một transaction", async () => {
  setup();
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, undefined);
  assert.deepEqual(res, { ok: true, code: CODE, quotation: {} });
  assert.equal(txnCalls.length, 1);
  const texts = txnCalls[0].map((c) => c.text);
  assert.ok(texts.some((t) => /UPDATE workflow_cycles/.test(t)));
  assert.ok(texts.some((t) => /quotation_customer_images/.test(t)));
  assert.ok(texts.some((t) => /INSERT INTO quotation_tasks/.test(t)));
  assert.ok(texts.some((t) => /INSERT INTO quotation_revisions/.test(t)));
  assert.ok(texts.some((t) => /INSERT INTO quotation_workflow_events/.test(t)));
  const rev = txnCalls[0].find((c) => /INSERT INTO quotation_revisions/.test(c.text));
  assert.equal(rev.params[3], "REV-01");
});

test("đổi trạng thái nằm cùng câu UPDATE chụp snapshot (không vi phạm quotations_draft_live_pair_chk)", async () => {
  setup();
  await submitQuotation(event, draftRow(), {});
  const calls = txnCalls[0];
  const snapIdx = calls.findIndex((c) => /quotation_customer_images/.test(c.text));
  assert.ok(snapIdx >= 0);
  const snap = calls[snapIdx];
  assert.match(snap.text, /UPDATE quotations q SET\s+workflow_status = \$5::workflow_status_enum/);
  assert.match(snap.text, /customer_id = NULL/);
  assert.match(snap.text, /q\.workflow_status = 'draft'::workflow_status_enum/);
  assert.deepEqual(snap.params, [CODE, C, K, "sales.user@example.com", "qa_rnd_review"]);
  assert.equal(
    calls.filter((c) => /UPDATE quotations SET workflow_status/.test(c.text)).length,
    0,
    "không còn câu đổi trạng thái riêng sau khi id khách/liên hệ đã bị xóa"
  );
  const eventIdx = calls.findIndex((c) => /INSERT INTO quotation_workflow_events/.test(c.text));
  assert.ok(snapIdx < eventIdx, "đổi trạng thái trước khi ghi workflow event");
});

test("không phải draft → 409, không mở transaction", async () => {
  setup();
  const res = await submitQuotation(event, draftRow({ workflow_status: "qa_rnd_review" }), {});
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.equal(txnCalls.length, 0);
});

test("không có cycle hiện tại → 409", async () => {
  setup();
  const res = await submitQuotation(event, draftRow({ current_cycle_id: null }), {});
  assert.equal(res.statusCode, 409);
  assert.equal(txnCalls.length, 0);
});

test("cycle đã submitted → 409", async () => {
  setup();
  cycleRow.submitted_at = "2026-01-01T00:00:00Z";
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 409);
  assert.match(errorOf(res).message, /already submitted/);
  assert.equal(txnCalls.length, 0);
});

test("cycle không tồn tại → 409", async () => {
  setup();
  cycleRow = null;
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 409);
  assert.equal(txnCalls.length, 0);
});

test("re_submit thiếu resubmitReason → 400", async () => {
  setup();
  cycleRow.cycle_type = "re_submit";
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 400);
  assert.match(errorOf(res).message, /resubmitReason/);
  assert.equal(txnCalls.length, 0);
});

test("re_submit có resubmitReason → ghi lý do vào cycle và event", async () => {
  setup();
  cycleRow.cycle_type = "re_submit";
  const res = await submitQuotation(event, draftRow(), { resubmitReason: "Khách đổi số lượng" });
  assert.equal(res.statusCode, undefined);
  const cyc = txnCalls[0].find((c) => /UPDATE workflow_cycles/.test(c.text));
  assert.equal(cyc.params[0], "Khách đổi số lượng");
});

for (const missing of ["customer_id", "contact_id"]) {
  test(`thiếu ${missing} → 400, không gọi kiểm khách/liên hệ`, async () => {
    setup();
    const res = await submitQuotation(event, draftRow({ [missing]: null }), {});
    assert.equal(res.statusCode, 400);
    assert.equal(errorOf(res).code, "VALIDATION_ERROR");
    assert.ok(!queries.some((q) => q.text === "validateSubmitCustomerContact"));
    assert.equal(txnCalls.length, 0);
  });
}

test("requireResubmit trên nháp NEW → 400, không mở transaction", async () => {
  setup();
  const res = await submitQuotation(event, draftRow(), { resubmitReason: "x" }, { requireResubmit: true });
  assert.equal(res.statusCode, 400);
  assert.equal(errorOf(res).code, "VALIDATION_ERROR");
  assert.equal(txnCalls.length, 0);
});

test("requireResubmit trên cycle re_submit → submit bình thường", async () => {
  setup();
  cycleRow.cycle_type = "re_submit";
  const res = await submitQuotation(event, draftRow(), { resubmitReason: "x" }, { requireResubmit: true });
  assert.equal(res.statusCode, undefined);
  assert.equal(txnCalls.length, 1);
});

test("khách/liên hệ không hợp lệ → trả nguyên lỗi từ validateSubmitCustomerContact", async () => {
  setup();
  custErr = { statusCode: 400, headers: {}, body: JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "x" } }) };
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res, custErr);
  const call = queries.find((q) => q.text === "validateSubmitCustomerContact");
  assert.deepEqual(call.params, [C, K]);
  assert.equal(txnCalls.length, 0);
});

test("không có dòng (validator thật) → 400", async () => {
  setup();
  lineRows = [];
  lineValidator = realLineItems.validateLineItemsForSubmit;
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 400);
  assert.match(errorOf(res).message, /At least one line item/);
  assert.equal(txnCalls.length, 0);
});

test("dòng không hợp lệ (validator thật, thiếu tên hàng) → 400", async () => {
  setup();
  lineRows = [{ line_number: 1, item_name: "" }];
  lineValidator = realLineItems.validateLineItemsForSubmit;
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 400);
  assert.equal(errorOf(res).code, "VALIDATION_ERROR");
  assert.equal(txnCalls.length, 0);
});

test("header chu kỳ quá độ dài (trước đây chặn ở Lưu nháp) → 400, không mở transaction", async () => {
  setup();
  headerRow = { desired_delivery_time: "x".repeat(201) };
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 400);
  assert.match(errorOf(res).message, /desiredDeliveryTime/);
  assert.equal(txnCalls.length, 0);
  const q = queries.find((x) => /FROM quotation_sales_data/.test(x.text));
  assert.deepEqual(q.params, [CYCLE]);
});

test("UPDATE snapshot + trạng thái trả 0 dòng (đã rời draft) → 409", async () => {
  setup();
  statusRows = [];
  const res = await submitQuotation(event, draftRow(), {});
  assert.equal(res.statusCode, 409);
  assert.match(errorOf(res).message, /must be in draft/);
});

test("transaction ném 23505 → service ném lỗi, handler trả 409 qua mapError", async () => {
  setup();
  txError = Object.assign(new Error("duplicate key"), { code: "23505" });
  await assert.rejects(() => submitQuotation(event, draftRow(), {}), { code: "23505" });

  setup();
  txError = Object.assign(new Error("duplicate key"), { code: "23505" });
  const res = await handler({
    ...event,
    routeKey: "POST /quotations/{code}/submit",
    pathParameters: { code: CODE },
    body: "{}",
  });
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.equal(txnCalls.length, 1);
});
