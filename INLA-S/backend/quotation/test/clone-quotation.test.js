const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("module");

/*
 * Clone báo giá (QUO-14, làm lại 2026-12-17): service `cloneQuotation` (dispatcher theo status nguồn), đường Sales
 * (nháp → nháp, chỉ dữ liệu Sales), `resolveLivingIdsForClone`, handler `clone` / `cloneOptions` và hai route.
 * Oracle theo openapi `cloneQuotation` + `getCloneOptions` và design clone-redo (mã lỗi: Sales non-draft 403, Sales gửi
 * copyThroughStep 403, ADMIN thiếu/sai step 400, nguồn draft không phải Sales chủ 404, khách mất 409, đính kèm 400).
 * DB giả: ghi lại SQL + tham số, không chạy SQL thật. `cloneThroughStep` (đường ADMIN) là file của luồng khác: stub ở đây,
 * test riêng ở clone-through-step.test.js. Ma trận vai trên API thật thuộc IT.
 */

const SOURCE_CODE = "QUO-261201-123-01";
const NEW_CODE = "QUO-261217-999-01";
const OWNER = "owner@example.com";
const OTHER_SALES = "other.sales@example.com";
const ADMIN_USER = "admin@example.com";
const CUST = "11111111-1111-4111-8111-111111111111";
const CONT = "22222222-2222-4222-8222-222222222222";
const SNAP_CUST = "33333333-3333-4333-8333-333333333333";
const SNAP_CONT = "44444444-4444-4444-8444-444444444444";
const LIVE_CUST = "55555555-5555-4555-8555-555555555555";
const LIVE_CONT = "66666666-6666-4666-8666-666666666666";
const ATT = "77777777-7777-4777-8777-777777777777";
const SRC_CYCLE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const CYCLE = "88888888-8888-4888-8888-888888888888";
const GEN_CODE = NEW_CODE; // mã do next_quotation_code cấp = mã đọc lại

const state = {};

function reset() {
  Object.assign(state, {
    queries: [],
    txn: [],
    rows: {},
    livingCustomer: true,
    livingContact: true,
    relation: true,
    snapCustomerSource: LIVE_CUST,
    snapContactSource: LIVE_CONT,
    throughCalls: [],
    throughResult: undefined,
    reachableCalls: [],
    reachableResult: [],
    codeCalls: [],
    attachments: [],
    invokes: [],
    invokeResult: undefined,
    invokeError: undefined,
    txnError: undefined,
    order: [],
  });
}
reset();

const inlaDb = {
  async query(text, params) {
    state.queries.push({ text, params });
    if (/FROM quotations q\b/.test(text)) return { rows: state.rows[params[0]] ? [state.rows[params[0]]] : [] };
    if (/FROM quotation_customer_snapshot WHERE id/.test(text)) {
      return { rows: [{ source_customer_id: state.snapCustomerSource }] };
    }
    if (/FROM quotation_contact_snapshot WHERE id/.test(text)) {
      return { rows: [{ source_contact_id: state.snapContactSource }] };
    }
    if (/SELECT id FROM customers WHERE/.test(text)) return { rows: state.livingCustomer ? [{ id: params[0] }] : [] };
    if (/SELECT id FROM customer_contacts WHERE/.test(text)) return { rows: state.livingContact ? [{ id: params[0] }] : [] };
    if (/next_quotation_code/.test(text)) {
      state.codeCalls.push(params);
      return { rows: [{ code: GEN_CODE }] };
    }
    if (/FROM customer_sales_relations/.test(text)) return { rows: state.relation ? [{ "?column?": 1 }] : [] };
    if (/FROM quotation_attachments/.test(text)) return { rows: state.attachments };
    throw new Error("query ngoài dự kiến: " + text.slice(0, 80));
  },
  async runWithRequestContext(_event, build) {
    const calls = [];
    state.order.push("txn");
    if (state.txnError) throw state.txnError;
    build({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    state.txn.push(calls);
    return [{ rows: [{ new_code: NEW_CODE, cycle_id: CYCLE }] }];
  },
  isDatabaseConfigured: () => true,
};

// Hình dạng QuotationDetailResponse (openapi) cho response 201 mẫu; `buildQuotationDetail` thật có test riêng.
function detailFor(code) {
  return {
    quotation: {
      code,
      salesOwnerUsername: OWNER,
      customerId: LIVE_CUST,
      contactId: LIVE_CONT,
      clonedFromSnapshotId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      clonedFromCode: SOURCE_CODE,
      workflowStatus: "draft",
      businessOutcome: "not_updated",
      currentCycleId: CYCLE,
      currentCycleNumber: 1,
      currentCycleType: "new",
    },
    currentCycle: { id: CYCLE, quotationId: code, cycleNumber: 1, cycleType: "new" },
    salesData: {},
    lineItems: [],
    executorConsolidation: { deliveryTerms: "", consolidationNote: "", paymentTerms: null, vatRate: 0 },
    customerSnapshot: null,
    tasks: [],
    previousCycleResult: null,
  };
}

require("./stub-external");
Object.assign(require("inla-s-db"), inlaDb);
process.env.S3_LAMBDA_NAME = "inla-s3";
// Lambda s3 giả (chép file đính kèm của nháp): ghi lại lời gọi và thứ tự so với transaction.
require("@aws-sdk/client-lambda").LambdaClient.prototype.send = async function send(command) {
  state.order.push("s3");
  state.invokes.push(JSON.parse(Buffer.from(command.input.Payload).toString("utf8")));
  if (state.invokeError) throw state.invokeError;
  return state.invokeResult ?? { Payload: Buffer.from(JSON.stringify({ ok: true, copied: state.attachments.length })) };
};
const original = Module.prototype.require;
// `require("./cloneThroughStep")` là lười (lúc gọi), nên bản vá này giữ nguyên suốt file test (file đó thuộc luồng khác).
const throughStub = {
  async cloneThroughStep(event, sourceRow, opts) {
    state.throughCalls.push({ event, sourceRow, opts });
    return state.throughResult ?? detailFor(NEW_CODE);
  },
  async reachableSteps(sourceRow) {
    state.reachableCalls.push(sourceRow);
    return state.reachableResult;
  },
};
Module.prototype.require = function patched(id) {
  if (id === "./aggregate") return { buildQuotationDetail: async (row) => detailFor(row.quotation_code) };
  if (id === "./cloneThroughStep" || id === "../services/cloneThroughStep") return throughStub;
  return original.apply(this, arguments);
};
const { cloneQuotation } = require("../src/services/quotations");
const { resolveLivingIdsForClone } = require("../src/services/headerSnapshots");
const { handler } = require("../src/index");
const { fail } = require("../src/lib/http");

const salesEvent = (username = OWNER) => ({ __principal: { role: "SALES", username, groups: ["SALES"] } });
const adminEvent = () => ({ __principal: { role: "ADMIN", username: ADMIN_USER, groups: ["ADMIN"] } });
const errorOf = (res) => JSON.parse(res.body).error;

function sourceRow(extra = {}) {
  return {
    quotation_code: SOURCE_CODE,
    sales_owner_username: OWNER,
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: SRC_CYCLE,
    customer_id: CUST,
    contact_id: CONT,
    customer_snapshot_id: null,
    contact_snapshot_id: null,
    ...extra,
  };
}

// ——— B-011: khách / liên hệ sống + quan hệ Sales (409) ———

test("B-011 khách và liên hệ còn sống (id trực tiếp) + Sales chủ còn quan hệ → trả {customerId, contactId}, không tra snapshot", async () => {
  reset();
  const out = await resolveLivingIdsForClone({ customer_id: CUST, contact_id: CONT, sales_owner_username: OWNER });
  assert.deepEqual(out, { customerId: CUST, contactId: CONT });
  assert.ok(!state.queries.some((q) => /_snapshot/.test(q.text)));
  assert.deepEqual(state.queries.find((q) => /FROM customers/.test(q.text)).params, [CUST]);
  assert.deepEqual(state.queries.find((q) => /FROM customer_contacts/.test(q.text)).params, [CONT, CUST]);
  assert.deepEqual(state.queries.find((q) => /FROM customer_sales_relations/.test(q.text)).params, [CUST, OWNER]);
});

test("B-011 nguồn đã chụp snapshot (id sống rỗng) → lấy id nguồn từ snapshot rồi trả id sống", async () => {
  reset();
  const out = await resolveLivingIdsForClone(
    sourceRow({ customer_id: null, contact_id: null, customer_snapshot_id: SNAP_CUST, contact_snapshot_id: SNAP_CONT })
  );
  assert.deepEqual(out, { customerId: LIVE_CUST, contactId: LIVE_CONT });
  assert.deepEqual(state.queries.find((q) => /quotation_customer_snapshot/.test(q.text)).params, [SNAP_CUST]);
  assert.deepEqual(state.queries.find((q) => /quotation_contact_snapshot/.test(q.text)).params, [SNAP_CONT]);
  assert.deepEqual(state.queries.find((q) => /FROM customer_sales_relations/.test(q.text)).params, [LIVE_CUST, OWNER]);
});

test("B-011 khách không còn → 409 CONFLICT «Customer or contact no longer exists.»", async () => {
  reset();
  state.livingCustomer = false;
  const res = await resolveLivingIdsForClone(sourceRow());
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.equal(errorOf(res).message, "Customer or contact no longer exists.");
});

test("B-011 liên hệ không còn → 409 CONFLICT", async () => {
  reset();
  state.livingContact = false;
  const res = await resolveLivingIdsForClone(sourceRow());
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
});

test("B-011 không có id sống lẫn snapshot → 409, không truy vấn khách/liên hệ/quan hệ", async () => {
  reset();
  const res = await resolveLivingIdsForClone(sourceRow({ customer_id: null, contact_id: null }));
  assert.equal(res.statusCode, 409);
  assert.equal(state.queries.length, 0);
});

test("B-011 Sales chủ mất quan hệ với khách → 409 CONFLICT, nói rõ Sales chủ", async () => {
  reset();
  state.relation = false;
  const res = await resolveLivingIdsForClone(sourceRow());
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.match(errorOf(res).message, /Sales owner is no longer assigned/);
});

// ——— Dispatcher cloneQuotation ———

test("B-010 nguồn không phải draft → chuyển cho cloneThroughStep(event, nguồn, {step}), trả đúng kết quả của nó", async () => {
  reset();
  const marker = { quotation: { code: "QUO-261217-555-01" } };
  state.throughResult = marker;
  const row = sourceRow({ workflow_status: "qa_rnd_review" });
  const event = adminEvent();
  const res = await cloneQuotation(event, row, { copyThroughStep: "sales_submitted" });
  assert.equal(res, marker);
  assert.equal(state.throughCalls.length, 1);
  assert.equal(state.throughCalls[0].event, event);
  assert.equal(state.throughCalls[0].sourceRow, row);
  assert.deepEqual(state.throughCalls[0].opts, { step: "sales_submitted" });
  assert.equal(state.txn.length, 0, "đường Sales không chạy");
});

test("B-010 nguồn draft → đường Sales, không gọi cloneThroughStep, copyThroughStep bị bỏ qua", async () => {
  reset();
  state.rows[NEW_CODE] = { quotation_code: NEW_CODE };
  await cloneQuotation(salesEvent(), sourceRow(), { copyThroughStep: undefined });
  assert.equal(state.throughCalls.length, 0);
  assert.equal(state.txn.length, 1);
});

test("B-012 copyAttachmentIds đã bỏ khỏi hợp đồng: dispatcher bỏ qua, không còn 400 «temporarily unavailable»", async () => {
  reset();
  const marker = { quotation: { code: "QUO-261217-556-01" } };
  state.throughResult = marker;
  const res = await cloneQuotation(adminEvent(), sourceRow({ workflow_status: "qa_rnd_review" }), {
    copyAttachmentIds: [ATT],
    copyThroughStep: "executor",
  });
  assert.equal(res, marker);
  assert.deepEqual(state.throughCalls[0].opts, { step: "executor" });
});

// ——— Đường Sales: nháp → nháp ———

test("B-011 service Sales: khách không còn → 409, không ghi DB", async () => {
  reset();
  state.livingCustomer = false;
  const res = await cloneQuotation(salesEvent(), sourceRow(), {});
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).message, "Customer or contact no longer exists.");
  assert.equal(state.txn.length, 0);
});

test("B-011 service Sales: Sales chủ mất quan hệ khách → 409, không ghi DB", async () => {
  reset();
  state.relation = false;
  const res = await cloneQuotation(salesEvent(), sourceRow(), {});
  assert.equal(res.statusCode, 409);
  assert.equal(state.txn.length, 0);
});

async function doSalesClone(row = sourceRow(), event = salesEvent()) {
  reset();
  state.rows[NEW_CODE] = { quotation_code: NEW_CODE };
  return cloneQuotation(event, row, {});
}

const S = { QUO: 0, CYCLE: 1, LINK: 2, SALES: 3, CONS: 4, TASK: 5, LINES: 6 };
const stmts = () => state.txn[0];
const allSql = () => stmts().map((c) => c.text).join("\n;\n");

test("B-013 thành công: MỘT transaction gồm 7 statement tuần tự đúng thứ tự (báo giá → chu kỳ → liên kết → Sales → EXECUTOR → task → dòng hàng)", async () => {
  await doSalesClone();
  assert.equal(state.txn.length, 1);
  const calls = stmts();
  assert.equal(calls.length, 7);
  const order = [
    /INSERT INTO quotation_source_snapshot[\s\S]*INSERT INTO quotations \(/,
    /^INSERT INTO workflow_cycles/,
    /^UPDATE quotations SET current_cycle_id/,
    /^INSERT INTO quotation_sales_data/,
    /^INSERT INTO quotation_executor_consolidation/,
    /^INSERT INTO quotation_tasks/,
    /^WITH link AS \(SELECT \$2::text AS new_code\)/,
  ];
  order.forEach((re, i) => assert.match(calls[i].text.trim(), re, `statement ${i + 1}`));
  // Không còn CTE `link AS (UPDATE …)`: UPDATE không thấy dòng INSERT cùng câu (lỗi 500 trên dev).
  assert.doesNotMatch(allSql(), /link AS \(\s*UPDATE/);
  assert.equal((allSql().match(/\bUPDATE\b/g) || []).length, 1);
});

test("B-013 tham số statement 1: mã mới, bản chụp nguồn, chủ = Sales chủ nguồn, id sống, created_by", async () => {
  await doSalesClone(sourceRow({ business_outcome: "not_updated" }));
  assert.deepEqual(stmts()[S.QUO].params, [
    GEN_CODE, // $1 quotation_code do next_quotation_code cấp
    SOURCE_CODE, // $2 source_code
    OWNER, // $3 chủ nguồn (bản chụp)
    "draft",
    "not_updated",
    CUST,
    CONT,
    null,
    null,
    OWNER, // $10 captured_by
    OWNER, // $11 chủ bản sao
    CUST, // $12 id sống
    CONT,
    OWNER, // $14 created_by
  ]);
});

test("B-013 tham số các statement sau: mã mới, chu kỳ nguồn, mã nguồn cho dòng hàng", async () => {
  await doSalesClone();
  const c = stmts();
  assert.deepEqual(c[S.CYCLE].params, [GEN_CODE]);
  assert.deepEqual(c[S.LINK].params, [GEN_CODE]);
  assert.deepEqual(c[S.SALES].params, [GEN_CODE, SRC_CYCLE]);
  assert.deepEqual(c[S.CONS].params, [GEN_CODE]);
  assert.deepEqual(c[S.TASK].params, [GEN_CODE]);
  assert.deepEqual(c[S.LINES].params, [SOURCE_CODE, GEN_CODE]);
});

test("B-013 bản sao thuộc Sales chủ nguồn (giữ nguyên chuỗi lưu)", async () => {
  await doSalesClone(sourceRow({ sales_owner_username: "Owner@Example.com" }), salesEvent(OWNER));
  assert.equal(stmts()[S.QUO].params[10], "Owner@Example.com");
});

test("B-013 tên người thao tác dài/khoảng trắng: captured_by và created_by cắt 256 ký tự", async () => {
  await doSalesClone(sourceRow(), salesEvent(`  ${"a".repeat(300)}  `));
  const p = stmts()[S.QUO].params;
  assert.equal(p[9], "a".repeat(256));
  assert.equal(p[13], "a".repeat(256));
});

test("B-013 tên người thao tác rỗng/null sau khi cắt → captured_by và created_by là null", async () => {
  for (const name of ["   ", null]) {
    await doSalesClone(sourceRow(), salesEvent(name));
    const p = stmts()[S.QUO].params;
    assert.equal(p[9], null);
    assert.equal(p[13], null);
  }
});

test("B-013 nguồn có snapshot khách (id sống rỗng): bản chụp nguồn giữ id snapshot, bản sao dùng id sống", async () => {
  await doSalesClone(
    sourceRow({ customer_id: null, contact_id: null, customer_snapshot_id: SNAP_CUST, contact_snapshot_id: SNAP_CONT })
  );
  const p = stmts()[S.QUO].params;
  assert.deepEqual(p.slice(5, 9), [null, null, SNAP_CUST, SNAP_CONT]);
  assert.deepEqual(p.slice(11, 13), [LIVE_CUST, LIVE_CONT]);
});

test("B-013 mã mới do next_quotation_code(chủ nguồn, sub của người gọi) cấp trước khi ghi; chạy đúng một lần", async () => {
  const event = { __principal: { role: "SALES", username: OWNER, groups: ["SALES"] }, requestContext: { authorizer: { jwt: { claims: { sub: "sub-123" } } } } };
  await doSalesClone(sourceRow({ sales_owner_username: "Owner@Example.com" }), event);
  assert.deepEqual(state.codeCalls, [["Owner@Example.com", "sub-123"]]);
  assert.equal(stmts()[S.QUO].params[0], GEN_CODE);
});

test("B-013 không có claim sub → userId rỗng khi xin mã", async () => {
  await doSalesClone();
  assert.deepEqual(state.codeCalls, [[OWNER, ""]]);
});

test("B-013 khách mất (409) → không xin mã báo giá mới", async () => {
  reset();
  state.livingCustomer = false;
  await cloneQuotation(salesEvent(), sourceRow(), {});
  assert.equal(state.codeCalls.length, 0);
});

test("B-014 SQL statement 1: bản chụp nguồn (source_quotation_id NULL) rồi báo giá mới có quotation_code/customer_code/customer_name/contact_full_name, tham chiếu bản chụp", async () => {
  await doSalesClone();
  const sql = stmts()[S.QUO].text;
  assert.match(sql, /INSERT INTO quotation_source_snapshot[\s\S]*?VALUES \(NULL, \$2, \$3, \$4::workflow_status_enum, \$5::business_outcome_enum,\s+\$6, \$7, \$8, \$9, \$10\)/);
  assert.match(sql, /INSERT INTO quotations \(\s*quotation_code, sales_owner_username, customer_id, contact_id, cloned_from_snapshot_id, created_by,\s*customer_code, customer_name, contact_full_name\s*\)/);
  assert.match(sql, /SELECT \$1, \$11, \$12, \$13, src_img\.id, \$14, c\.code, c\.name, cc\.full_name\s+FROM src_img, customers c, customer_contacts cc\s+WHERE c\.id = \$12 AND cc\.id = \$13/);
});

test("B-014 SQL statement 2-4: chu kỳ 1 loại new, báo giá trỏ chu kỳ đó, dữ liệu Sales chép từ chu kỳ nguồn", async () => {
  await doSalesClone();
  const c = stmts();
  assert.match(c[S.CYCLE].text, /INSERT INTO workflow_cycles \(quotation_code, cycle_number, cycle_type\) VALUES \(\$1, 1, 'new'\)/);
  assert.match(c[S.LINK].text, /SET current_cycle_id =\s+\(SELECT id FROM workflow_cycles WHERE quotation_code = \$1 AND cycle_number = 1\)\s+WHERE quotation_code = \$1/);
  assert.match(c[S.SALES].text, /JOIN quotation_sales_data s ON s\.workflow_cycle_id = \$2\s+WHERE wc\.quotation_code = \$1 AND wc\.cycle_number = 1/);
});

test("B-014 SQL statement 5-6: tổng hợp EXECUTOR rỗng, đúng một task sales_draft in_progress (không SLA)", async () => {
  await doSalesClone();
  const c = stmts();
  const sql = allSql();
  assert.match(c[S.CONS].text, /INSERT INTO quotation_executor_consolidation \(workflow_cycle_id, quotation_code\)\s+SELECT id, quotation_code FROM workflow_cycles/);
  assert.equal((sql.match(/INSERT INTO quotation_tasks/g) || []).length, 1);
  assert.match(c[S.TASK].text, /'sales_draft'::task_type_enum, 'in_progress'::task_status_enum/);
  assert.doesNotMatch(sql, /sla_/);
});

test("B-014 clone nháp KHÔNG ghi workflow event (bảng append-only: nháp có event thì deleteDraft không xóa được; lịch sử bắt đầu từ lần Gửi)", async () => {
  await doSalesClone();
  assert.doesNotMatch(allSql(), /quotation_workflow_events/);
  assert.doesNotMatch(allSql(), /'clone'::workflow_action_type_enum/);
});

test("B-014 SQL statement 7: dòng hàng chép header + Sales từ nguồn theo mã nguồn ($1), đích là mã mới ($2)", async () => {
  await doSalesClone();
  const sql = stmts()[S.LINES].text;
  assert.match(sql, /JOIN quotation_line_items li ON li\.quotation_code = \$1/);
  assert.match(sql, /JOIN quotation_line_items_sales s ON s\.quotation_code = \$1/);
  assert.match(sql, /WITH link AS \(SELECT \$2::text AS new_code\)/);
});

test("B-015 SQL không sao chép dữ liệu QA / R&D / bản in từ nguồn (chỉ dữ liệu Sales), nhưng vẫn tạo đủ hàng rỗng", async () => {
  await doSalesClone();
  const sql = allSql();
  assert.doesNotMatch(sql, /JOIN quotation_line_items_qa\b/);
  assert.doesNotMatch(sql, /JOIN quotation_line_items_rnd\b/);
  assert.doesNotMatch(sql, /JOIN quotation_line_items_rnd_print_plates\b/);
  assert.match(sql, /INSERT INTO quotation_line_items_qa \(quotation_code, line_number\)/);
  assert.match(sql, /INSERT INTO quotation_line_items_rnd \(quotation_code, line_number\)/);
  assert.match(sql, /INSERT INTO quotation_line_items_rnd_print_plates \(quotation_code, line_number, plate_no\)[\s\S]*?generate_series\(1, 7\)/);
});

test("B-015 SQL không sao chép dữ liệu EXECUTOR: không đọc quotation_line_execution nguồn, không line_remark, đơn giá NULL", async () => {
  await doSalesClone();
  const sql = allSql();
  assert.doesNotMatch(sql, /JOIN quotation_line_execution\b/);
  assert.doesNotMatch(sql, /line_remark/);
  assert.match(sql, /INSERT INTO quotation_line_execution \(quotation_code, line_number, unit_price\)\s+SELECT quotation_code, line_number, NULL::numeric FROM ins_line_headers/);
  assert.doesNotMatch(sql, /sales_won|sales_actual_unit_price|executor_rejected/);
});

test("B-015 SQL không sao chép task/SLA của nguồn, lịch sử, outcome; nguồn không có file thì không ghi đính kèm", async () => {
  await doSalesClone();
  const sql = allSql();
  assert.doesNotMatch(sql, /quotation_attachments/);
  assert.doesNotMatch(sql, /FROM quotation_tasks|JOIN quotation_tasks/);
  assert.doesNotMatch(sql, /business_outcome\s*[,)]?\s*(FROM|=)/i);
});

test("B-015 SQL không sửa/xóa bản ghi nguồn: không DELETE, chỉ một UPDATE trên báo giá mới (theo mã mới)", async () => {
  await doSalesClone();
  assert.doesNotMatch(allSql(), /\bDELETE\b/);
  assert.match(stmts()[S.LINK].text, /WHERE quotation_code = \$1/);
  assert.deepEqual(stmts()[S.LINK].params, [GEN_CODE]);
});

test("B-016 trả chi tiết của mã MỚI do truy vấn trả về, đọc lại đúng mã mới", async () => {
  const res = await doSalesClone();
  assert.equal(res.quotation.code, NEW_CODE);
  const fetched = state.queries.filter((q) => /FROM quotations q\b/.test(q.text));
  assert.equal(fetched.length, 1);
  assert.deepEqual(fetched[0].params, [NEW_CODE]);
  assert.notEqual(res.quotation.code, SOURCE_CODE);
});

// ——— Handler `clone`: quyền theo status nguồn ———

function apiEvent({
  code = SOURCE_CODE,
  body,
  groups = ["SALES"],
  routeKey = "POST /quotations/{code}/clone",
  username = OWNER,
  claims = true,
} = {}) {
  return {
    routeKey,
    pathParameters: { code },
    requestContext: claims
      ? { authorizer: { jwt: { claims: { username, sub: "u-1", "cognito:groups": groups } } } }
      : {},
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  };
}

function seed(extra = {}) {
  reset();
  state.rows[SOURCE_CODE] = sourceRow(extra);
  state.rows[NEW_CODE] = { quotation_code: NEW_CODE };
}

const NON_DRAFT = "qa_rnd_review";

function assertNothingWritten() {
  assert.equal(state.txn.length, 0, "không ghi DB");
  assert.equal(state.throughCalls.length, 0, "không gọi cloneThroughStep");
}

test("B-020 Sales chủ clone nháp của mình (không body) → 201 + chi tiết bản sao, một lần ghi, không gọi cloneThroughStep", async () => {
  seed();
  const res = await handler(apiEvent());
  assert.equal(res.statusCode, 201);
  assert.equal(JSON.parse(res.body).quotation.code, NEW_CODE);
  assert.equal(state.txn.length, 1);
  assert.equal(state.throughCalls.length, 0);
  assert.equal(state.txn[0][0].params[10], OWNER);
});

test("B-020 Sales chủ gửi body rỗng {} hoặc copyAttachmentIds rỗng → 201", async () => {
  for (const body of [{}, {}]) {
    seed();
    const res = await handler(apiEvent({ body }));
    assert.equal(res.statusCode, 201);
  }
});

test("B-020 người có cả SALES và ADMIN clone nháp của chính mình → đi đường Sales (201)", async () => {
  seed();
  const res = await handler(apiEvent({ groups: ["SALES", "ADMIN"] }));
  assert.equal(res.statusCode, 201);
  assert.equal(state.txn.length, 1);
  assert.equal(state.throughCalls.length, 0);
});

for (const step of ["sales_draft", "executor", "khong-hop-le", null]) {
  test(`B-024 Sales gửi copyThroughStep=${JSON.stringify(step)} trên nháp của mình → 403 FORBIDDEN (kể cả giá trị sai), không ghi DB`, async () => {
    seed();
    const res = await handler(apiEvent({ body: { copyThroughStep: step } }));
    assert.equal(res.statusCode, 403);
    assert.equal(errorOf(res).code, "FORBIDDEN");
    assertNothingWritten();
  });
}

test("B-025 nháp của Sales khác → 404 (không đọc được), không gọi service", async () => {
  seed({ sales_owner_username: OWNER });
  const res = await handler(apiEvent({ username: OTHER_SALES }));
  assert.equal(res.statusCode, 404);
  assert.equal(errorOf(res).code, "NOT_FOUND");
  assertNothingWritten();
  assert.ok(!state.queries.some((q) => /SELECT id FROM customers|customer_sales_relations/.test(q.text)));
});

test("B-025 nháp mà người gọi là ADMIN → 404 (ADMIN không đọc được nháp), kể cả có copyThroughStep", async () => {
  for (const body of [undefined, { copyThroughStep: "executor" }]) {
    seed();
    const res = await handler(apiEvent({ groups: ["ADMIN"], username: ADMIN_USER, body }));
    assert.equal(res.statusCode, 404);
    assertNothingWritten();
  }
});

test("B-026 Sales chủ clone báo giá của mình ĐÃ rời nháp → 403 FORBIDDEN, không ghi DB", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(apiEvent({ body: { copyThroughStep: "sales_submitted" } }));
  assert.equal(res.statusCode, 403);
  assert.equal(errorOf(res).code, "FORBIDDEN");
  assertNothingWritten();
});

test("B-026 Sales khác clone báo giá non-draft của người khác → 404 (Sales không đọc được báo giá của người khác)", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(apiEvent({ username: OTHER_SALES, body: { copyThroughStep: "executor" } }));
  assert.equal(res.statusCode, 404);
  assertNothingWritten();
});

for (const group of ["QA", "R&D", "EXECUTOR", "DIRECTOR", "ACCOUNTING"]) {
  test(`B-026 ${group} (đọc được báo giá non-draft) clone → 403 FORBIDDEN, không ghi DB`, async () => {
    seed({ workflow_status: NON_DRAFT });
    const res = await handler(apiEvent({ groups: [group], body: { copyThroughStep: "executor" } }));
    assert.equal(res.statusCode, 403);
    assert.equal(errorOf(res).code, "FORBIDDEN");
    assertNothingWritten();
  });
}

for (const [step, status] of [
  ["sales_draft", "qa_rnd_review"],
  ["sales_submitted", "executor_consolidation"],
  ["qa_rnd", "approved"],
  ["executor", "closed"],
]) {
  test(`B-027 ADMIN clone nguồn ${status} với copyThroughStep=${step} → 201, giao cho cloneThroughStep({step: ${step}})`, async () => {
    seed({ workflow_status: status });
    const res = await handler(apiEvent({ groups: ["ADMIN"], username: ADMIN_USER, body: { copyThroughStep: step } }));
    assert.equal(res.statusCode, 201);
    assert.equal(JSON.parse(res.body).quotation.code, NEW_CODE);
    assert.equal(state.throughCalls.length, 1);
    assert.equal(state.throughCalls[0].sourceRow.quotation_code, SOURCE_CODE);
    assert.deepEqual(state.throughCalls[0].opts, { step });
    assert.equal(state.txn.length, 0, "đường Sales không chạy");
  });
}

for (const [label, body] of [
  ["không body", undefined],
  ["body rỗng", {}],
  ["copyThroughStep null", { copyThroughStep: null }],
  ["copyThroughStep chuỗi rỗng", { copyThroughStep: "" }],
  ["copyThroughStep sai giá trị", { copyThroughStep: "approved" }],
  ["copyThroughStep sai kiểu", { copyThroughStep: 3 }],
]) {
  test(`B-028 ADMIN clone non-draft với ${label} → 400 VALIDATION_ERROR, không gọi cloneThroughStep`, async () => {
    seed({ workflow_status: NON_DRAFT });
    const res = await handler(apiEvent({ groups: ["ADMIN"], username: ADMIN_USER, body }));
    assert.equal(res.statusCode, 400);
    assert.equal(errorOf(res).code, "VALIDATION_ERROR");
    assertNothingWritten();
  });
}

test("B-028 ADMIN clone non-draft kèm copyAttachmentIds (đã bỏ khỏi hợp đồng) → bỏ qua, vẫn 201", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(
    apiEvent({ groups: ["ADMIN"], username: ADMIN_USER, body: { copyThroughStep: "executor", copyAttachmentIds: [ATT] } })
  );
  assert.equal(res.statusCode, 201);
  assert.deepEqual(state.throughCalls[0].opts, { step: "executor" });
});

test("B-029 cloneThroughStep trả 409 (bước chưa qua / khách mất) → handler chuyển nguyên 409 CONFLICT", async () => {
  seed({ workflow_status: NON_DRAFT });
  state.throughResult = fail(409, "CONFLICT", "Step not reached.");
  const res = await handler(apiEvent({ groups: ["ADMIN"], username: ADMIN_USER, body: { copyThroughStep: "executor" } }));
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.equal(errorOf(res).message, "Step not reached.");
});

test("B-029 đường Sales: mất quan hệ khách → handler chuyển nguyên 409", async () => {
  seed();
  state.relation = false;
  const res = await handler(apiEvent());
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.equal(state.txn.length, 0);
});

test("B-020 body JSON hỏng → 400 VALIDATION_ERROR, không ghi DB", async () => {
  seed();
  const res = await handler(apiEvent({ body: "{hỏng" }));
  assert.equal(res.statusCode, 400);
  assert.equal(errorOf(res).code, "VALIDATION_ERROR");
  assertNothingWritten();
});

for (const value of ["không-phải-mảng", [ATT]]) {
  test(`B-020 copyAttachmentIds (${JSON.stringify(value)}) trên nháp của mình: đã bỏ khỏi hợp đồng → bỏ qua, 201`, async () => {
    seed();
    const res = await handler(apiEvent({ body: { copyAttachmentIds: value } }));
    assert.equal(res.statusCode, 201);
  });
}

test("B-020 chưa đăng nhập (không có claims) → 401, không đọc DB", async () => {
  seed();
  const res = await handler(apiEvent({ claims: false }));
  assert.equal(res.statusCode, 401);
  assert.equal(state.queries.length, 0);
});

test("B-020 nhóm không thuộc module báo giá → 403 và không đọc DB", async () => {
  seed();
  const res = await handler(apiEvent({ groups: ["KHACH"] }));
  assert.equal(res.statusCode, 403);
  assert.equal(state.queries.length, 0);
});

for (const bad of ["abc", "QUO-1-2-3", "QUO-261201-123-1", "../x"]) {
  test(`B-021 mã trong đường dẫn sai định dạng «${bad}» → 400 VALIDATION_ERROR, không đọc DB`, async () => {
    seed();
    const res = await handler(apiEvent({ code: bad }));
    assert.equal(res.statusCode, 400);
    assert.equal(errorOf(res).code, "VALIDATION_ERROR");
    assert.equal(state.queries.length, 0);
  });
}

test("B-021 mã đúng định dạng nhưng không tồn tại → 404 NOT_FOUND, không gọi service", async () => {
  seed();
  const res = await handler(apiEvent({ code: "QUO-261201-123-77" }));
  assert.equal(res.statusCode, 404);
  assert.equal(errorOf(res).code, "NOT_FOUND");
  assertNothingWritten();
});

test("B-022 route POST …/clone được dispatch tới clone; GET/PUT cùng đường dẫn không", async () => {
  seed();
  assert.equal((await handler(apiEvent())).statusCode, 201);
  assert.equal(state.txn.length, 1);

  seed();
  for (const routeKey of ["GET /quotations/{code}/clone", "PUT /quotations/{code}/clone"]) {
    const res = await handler(apiEvent({ routeKey }));
    assert.equal(res.statusCode, 404, routeKey);
    assert.equal(errorOf(res).code, "NOT_FOUND");
  }
  assert.equal(state.txn.length, 0);
});

test("B-023 response 201 có đủ khối của QuotationDetailResponse; ghi JSON mẫu khi có CLONE_RESPONSE_OUT", async () => {
  seed();
  const res = await handler(apiEvent());
  assert.equal(res.statusCode, 201);
  assert.match(res.headers["content-type"], /application\/json/);
  const body = JSON.parse(res.body);
  for (const key of ["quotation", "currentCycle", "salesData", "lineItems", "executorConsolidation", "tasks"]) {
    assert.ok(key in body, `thiếu khối ${key}`);
  }
  assert.equal(body.quotation.workflowStatus, "draft");
  assert.equal(body.quotation.businessOutcome, "not_updated");
  assert.equal(body.quotation.currentCycleType, "new");
  assert.equal(body.quotation.clonedFromCode, SOURCE_CODE);
  if (process.env.CLONE_RESPONSE_OUT) fs.writeFileSync(process.env.CLONE_RESPONSE_OUT, res.body);
});

// ——— Handler `cloneOptions` + route ———

const optionsEvent = (extra = {}) =>
  apiEvent({ routeKey: "GET /quotations/{code}/clone-options", groups: ["ADMIN"], username: ADMIN_USER, ...extra });

test("B-030 ADMIN, nguồn non-draft → 200 {steps} đúng như reachableSteps trả, truyền đúng hàng nguồn", async () => {
  seed({ workflow_status: NON_DRAFT });
  state.reachableResult = [
    { step: "sales_draft", resultStatus: "draft" },
    { step: "sales_submitted", resultStatus: "qa_rnd_review" },
  ];
  const res = await handler(optionsEvent());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { steps: state.reachableResult });
  assert.equal(state.reachableCalls.length, 1);
  assert.equal(state.reachableCalls[0].quotation_code, SOURCE_CODE);
  assert.equal(state.txn.length, 0);
});

test("B-030 nguồn chưa qua bước nào → 200 {steps: []}", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(optionsEvent());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { steps: [] });
});

for (const group of ["QA", "R&D", "EXECUTOR", "DIRECTOR", "ACCOUNTING"]) {
  test(`B-031 ${group} gọi clone-options trên báo giá non-draft → 403 FORBIDDEN`, async () => {
    seed({ workflow_status: NON_DRAFT });
    const res = await handler(optionsEvent({ groups: [group], username: `${group}@example.com` }));
    assert.equal(res.statusCode, 403);
    assert.equal(errorOf(res).code, "FORBIDDEN");
    assert.equal(state.reachableCalls.length, 0);
  });
}

test("B-031 Sales chủ gọi clone-options trên báo giá non-draft của mình → 403", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(optionsEvent({ groups: ["SALES"], username: OWNER }));
  assert.equal(res.statusCode, 403);
  assert.equal(state.reachableCalls.length, 0);
});

test("B-031 Sales khác gọi clone-options trên báo giá non-draft của người khác → 404 (ngoài phạm vi đọc, trước kiểm quyền)", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(optionsEvent({ groups: ["SALES"], username: OTHER_SALES }));
  assert.equal(res.statusCode, 404);
  assert.equal(state.reachableCalls.length, 0);
});

test("B-032 nguồn draft → 404 với ADMIN (không đọc được nháp)", async () => {
  seed();
  const res = await handler(optionsEvent());
  assert.equal(res.statusCode, 404);
  assert.equal(errorOf(res).code, "NOT_FOUND");
  assert.equal(state.reachableCalls.length, 0);
});

test("B-032 nguồn draft → Sales chủ thấy 403 (đọc được nhưng không phải ADMIN)", async () => {
  seed();
  const res = await handler(optionsEvent({ groups: ["SALES"], username: OWNER }));
  assert.equal(res.statusCode, 403);
});

test("B-032 người có cả SALES và ADMIN, nguồn là nháp của chính mình → 404 (nháp không có tùy chọn clone ADMIN)", async () => {
  seed();
  const res = await handler(optionsEvent({ groups: ["SALES", "ADMIN"], username: OWNER }));
  assert.equal(res.statusCode, 404);
  assert.equal(state.reachableCalls.length, 0);
});

test("B-032 mã không tồn tại → 404; mã sai định dạng → 400; chưa đăng nhập → 401", async () => {
  seed({ workflow_status: NON_DRAFT });
  assert.equal((await handler(optionsEvent({ code: "QUO-261201-123-77" }))).statusCode, 404);
  assert.equal((await handler(optionsEvent({ code: "abc" }))).statusCode, 400);
  assert.equal((await handler(optionsEvent({ claims: false }))).statusCode, 401);
});

test("B-033 route GET …/clone-options dispatch tới cloneOptions; POST cùng đường dẫn thì không", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(optionsEvent({ routeKey: "POST /quotations/{code}/clone-options" }));
  assert.equal(res.statusCode, 404);
  assert.equal(errorOf(res).code, "NOT_FOUND");
  assert.equal(state.reachableCalls.length, 0);
});

test("B-033 response 200 của clone-options là JSON có steps dạng mảng", async () => {
  seed({ workflow_status: NON_DRAFT });
  const res = await handler(optionsEvent());
  assert.match(res.headers["content-type"], /application\/json/);
  assert.ok(Array.isArray(JSON.parse(res.body).steps));
});

// ——— Đường Sales: chép file Sales (2026-12-18) ———

const att = (line_number, section, attachment) => ({
  line_number,
  section,
  attachment,
  mime_type: "image/png",
  file_size_bytes: "4096",
});

async function salesCloneWith(files, arrange = () => {}) {
  reset();
  state.rows[NEW_CODE] = { quotation_code: NEW_CODE };
  state.attachments = files;
  arrange();
  return cloneQuotation(salesEvent(), sourceRow(), {});
}

test("CLN-ATT Sales clone nháp: chỉ hỏi file section sales còn sống của mã nguồn", async () => {
  await salesCloneWith([]);
  const q = state.queries.find((x) => /FROM quotation_attachments/.test(x.text));
  assert.deepEqual(q.params, [SOURCE_CODE, ["sales"]]);
  assert.match(q.text, /deleted_at IS NULL/);
});

test("CLN-ATT nguồn không có file → không gọi Lambda s3, vẫn đúng 7 statement, không ghi quotation_attachments", async () => {
  await salesCloneWith([]);
  assert.equal(state.invokes.length, 0);
  assert.equal(state.txn[0].length, 7);
  assert.ok(!state.txn[0].some((c) => /quotation_attachments/.test(c.text)));
});

test("CLN-ATT có file Sales → chép S3 sang mã MỚI trước transaction, statement thứ 8 ghi dòng file sau dòng hàng", async () => {
  const res = await salesCloneWith([att(1, "sales", "a.png"), att(2, "sales", "b.png")]);
  assert.equal(res.quotation.code, NEW_CODE);
  assert.deepEqual(state.order, ["s3", "txn"]);
  assert.deepEqual(state.invokes, [
    {
      source: "inla.quotation",
      action: "copyQuotationObjects",
      sourceCode: SOURCE_CODE,
      targetCode: GEN_CODE,
      files: [
        { lineNumber: 1, section: "sales", fileName: "a.png" },
        { lineNumber: 2, section: "sales", fileName: "b.png" },
      ],
    },
  ]);
  const calls = state.txn[0];
  assert.equal(calls.length, 8);
  assert.match(calls[6].text, /^WITH link AS/, "dòng hàng là statement 7");
  assert.match(calls[7].text, /^INSERT INTO quotation_attachments/);
  assert.deepEqual(calls[7].params, [
    GEN_CODE,
    OWNER, // uploaded_by = Sales đang clone
    [1, 2],
    ["sales", "sales"],
    ["a.png", "b.png"],
    [`quotations/${GEN_CODE}/1/sales/a.png`, `quotations/${GEN_CODE}/2/sales/b.png`],
    ["image/png", "image/png"],
    ["4096", "4096"],
  ]);
});

test("CLN-ATT object nguồn mất → 201, chỉ ghi dòng file đã chép, response liệt kê file bị bỏ qua", async () => {
  const missing = [{ lineNumber: 2, section: "sales", fileName: "b.png" }];
  const res = await salesCloneWith([att(1, "sales", "a.png"), att(2, "sales", "b.png")], () => {
    state.invokeResult = { Payload: Buffer.from(JSON.stringify({ ok: true, copied: 1, missing })) };
  });
  assert.deepEqual(res.missingAttachments, missing);
  assert.deepEqual(state.txn[0][7].params[4], ["a.png"]);
});

test("CLN-ATT S3 lỗi → 500, không mở transaction (không tạo bản sao nháp)", async () => {
  const log = console.error;
  console.error = () => {};
  try {
    const res = await salesCloneWith([att(1, "sales", "a.png")], () => (state.invokeError = new Error("throttled")));
    assert.equal(res.statusCode, 500);
    assert.equal(errorOf(res).code, "INTERNAL_ERROR");
    assert.equal(state.txn.length, 0);
  } finally {
    console.error = log;
  }
});

test("CLN-ATT qua handler: Sales clone nháp có file → 201", async () => {
  seed();
  state.attachments = [att(1, "sales", "a.png")];
  const res = await handler(apiEvent());
  assert.equal(res.statusCode, 201);
  assert.equal(state.invokes.length, 1);
  assert.equal(state.txn[0].length, 8);
});

test("CLN-ATT Sales clone: DB lỗi sau khi đã chép S3 → lỗi gốc được ném lại và có log mã mới", async () => {
  reset();
  state.rows[NEW_CODE] = { quotation_code: NEW_CODE };
  state.attachments = [att(1, "sales", "a.png")];
  state.txnError = new Error("deadlock");
  const logs = [];
  const log = console.error;
  console.error = (line) => logs.push(JSON.parse(line));
  try {
    await assert.rejects(cloneQuotation(salesEvent(), sourceRow(), {}), /deadlock/);
  } finally {
    console.error = log;
  }
  assert.equal(logs.length, 1);
  assert.equal(logs[0].targetCode, GEN_CODE);
});
