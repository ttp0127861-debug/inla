const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/*
 * ADMIN clone báo giá không phải nháp đến một bước (`cloneThroughStep`, `reachableSteps`).
 * Oracle: openapi `POST /quotations/{code}/clone` + `GET …/clone-options` và design clone 2026-12-17:
 * bước → status (sales_draft→draft, sales_submitted→qa_rnd_review, qa_rnd→executor_consolidation,
 * executor→approved|rejected), dữ liệu cộng dồn, task + SLA từ lúc clone, một event `clone`, ảnh chụp nguồn.
 * DB giả: ghi lại SQL + tham số, không chạy SQL thật. Ràng buộc cần DB thật (CHECK cặp khách/snapshot, trigger rule
 * non-draft, FK) thuộc IT.
 */

const SOURCE_CODE = "QUO-261201-123-004";
const NEW_CODE = "QUO-261217-123-001";
const OWNER = "sales.owner@example.com";
const ADMIN = "admin@example.com";
const CUST = "11111111-1111-4111-8111-111111111111";
const CONT = "22222222-2222-4222-8222-222222222222";
const SNAP_CUST = "33333333-3333-4333-8333-333333333333";
const SNAP_CONT = "44444444-4444-4444-8444-444444444444";
const LIVE_CUST = "55555555-5555-4555-8555-555555555555";
const LIVE_CONT = "66666666-6666-4666-8666-666666666666";
const CYCLE = "88888888-8888-4888-8888-888888888888";

const state = {};
function reset() {
  Object.assign(state, {
    queries: [],
    txn: [],
    completedTasks: [],
    priced: 1,
    customerAlive: true,
    contactAlive: true,
    relationActive: true,
    snapCustomerSource: LIVE_CUST,
    snapContactSource: LIVE_CONT,
    nextCodeRows: [{ code: NEW_CODE }],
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
    if (/FROM quotation_tasks/.test(text)) return { rows: state.completedTasks.map((task_type) => ({ task_type })) };
    if (/FROM quotation_line_execution/.test(text)) return { rows: [{ priced: state.priced }] };
    if (/FROM quotation_customer_snapshot WHERE id/.test(text)) return { rows: [{ source_customer_id: state.snapCustomerSource }] };
    if (/FROM quotation_contact_snapshot WHERE id/.test(text)) return { rows: [{ source_contact_id: state.snapContactSource }] };
    if (/SELECT id FROM customers WHERE/.test(text)) return { rows: state.customerAlive ? [{ id: params[0] }] : [] };
    if (/SELECT id FROM customer_contacts WHERE/.test(text)) return { rows: state.contactAlive ? [{ id: params[0] }] : [] };
    if (/FROM customer_sales_relations/.test(text)) return { rows: state.relationActive ? [{ "?column?": 1 }] : [] };
    if (/next_quotation_code/.test(text)) return { rows: state.nextCodeRows };
    if (/FROM quotation_attachments/.test(text)) return { rows: state.attachments };
    if (/FROM quotations q\b/.test(text)) return { rows: [{ quotation_code: params[0] }] };
    throw new Error("query ngoài dự kiến: " + text.slice(0, 80));
  },
  async runWithRequestContext(_event, build) {
    const calls = [];
    state.order.push("txn");
    if (state.txnError) throw state.txnError;
    build({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    state.txn.push(calls);
    return calls.map(() => ({ rows: [] }));
  },
  isDatabaseConfigured: () => true,
};

require("./stub-external");
Object.assign(require("inla-s-db"), inlaDb);
process.env.S3_LAMBDA_NAME = "inla-s3";
// Lambda s3 giả (chép file đính kèm): ghi lại lời gọi và thứ tự so với transaction.
require("@aws-sdk/client-lambda").LambdaClient.prototype.send = async function send(command) {
  state.order.push("s3");
  state.invokes.push(JSON.parse(Buffer.from(command.input.Payload).toString("utf8")));
  if (state.invokeError) throw state.invokeError;
  return state.invokeResult ?? { Payload: Buffer.from(JSON.stringify({ ok: true, copied: state.attachments.length })) };
};
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "./aggregate") {
    return { buildQuotationDetail: async (row) => ({ quotation: { code: row.quotation_code, workflowStatus: "from-detail" } }) };
  }
  return original.apply(this, arguments);
};
const { cloneThroughStep, reachableSteps, STEPS } = require("../src/services/cloneThroughStep");
Module.prototype.require = original;

const adminEvent = () => ({ __principal: { role: "ADMIN", username: ADMIN, groups: ["ADMIN"] } });
const errorOf = (res) => JSON.parse(res.body).error;

function sourceRow(extra = {}) {
  return {
    quotation_code: SOURCE_CODE,
    sales_owner_username: OWNER,
    workflow_status: "closed",
    business_outcome: "won",
    current_cycle_id: CYCLE,
    cycle_submitted_at: "2026-12-01T01:00:00.000Z",
    customer_id: null,
    contact_id: null,
    customer_snapshot_id: SNAP_CUST,
    contact_snapshot_id: SNAP_CONT,
    ...extra,
  };
}

const stmt = (calls, re) => calls.find((c) => re.test(c.text));
const stmtsOf = (calls, re) => calls.filter((c) => re.test(c.text));

// ——— reachableSteps (GET clone-options) ———

test("CLN-OPT nguồn nháp → không có bước nào", async () => {
  reset();
  assert.deepEqual(await reachableSteps(sourceRow({ workflow_status: "draft" })), []);
  assert.equal(state.queries.length, 0);
});

const REACH_CASES = [
  {
    name: "qa_rnd_review: qua sales_draft và sales_submitted",
    row: { workflow_status: "qa_rnd_review" },
    expected: [
      { step: "sales_draft", resultStatus: "draft" },
      { step: "sales_submitted", resultStatus: "qa_rnd_review" },
    ],
  },
  {
    name: "executor_consolidation: thêm qa_rnd",
    row: { workflow_status: "executor_consolidation" },
    expected: [
      { step: "sales_draft", resultStatus: "draft" },
      { step: "sales_submitted", resultStatus: "qa_rnd_review" },
      { step: "qa_rnd", resultStatus: "executor_consolidation" },
    ],
  },
  {
    name: "approved (≥1 SKU có giá): đủ 4 bước, executor → approved",
    row: { workflow_status: "approved" },
    expectedLast: { step: "executor", resultStatus: "approved" },
    len: 4,
  },
  {
    name: "rejected (mọi SKU bị từ chối): executor → rejected",
    row: { workflow_status: "rejected" },
    priced: 0,
    expectedLast: { step: "executor", resultStatus: "rejected" },
    len: 4,
  },
  {
    name: "closed (đã chốt) vẫn đủ 4 bước",
    row: { workflow_status: "closed" },
    expectedLast: { step: "executor", resultStatus: "approved" },
    len: 4,
  },
  {
    name: "cancelled chưa từng gửi (chu kỳ chưa submitted_at, không task xong): chỉ sales_draft",
    row: { workflow_status: "cancelled", cycle_submitted_at: null },
    expected: [{ step: "sales_draft", resultStatus: "draft" }],
  },
  {
    name: "cancelled sau khi gửi (có submitted_at): sales_draft + sales_submitted",
    row: { workflow_status: "cancelled" },
    expected: [
      { step: "sales_draft", resultStatus: "draft" },
      { step: "sales_submitted", resultStatus: "qa_rnd_review" },
    ],
  },
  {
    name: "cancelled khi QA/R&D xong (task qa_rnd_review completed): có qa_rnd, chưa có executor",
    row: { workflow_status: "cancelled" },
    tasks: ["sales_draft", "qa_rnd_review"],
    expected: [
      { step: "sales_draft", resultStatus: "draft" },
      { step: "sales_submitted", resultStatus: "qa_rnd_review" },
      { step: "qa_rnd", resultStatus: "executor_consolidation" },
    ],
  },
  {
    name: "cancelled sau khi EXECUTOR xong (task executor_consolidation completed): đủ 4 bước kể cả khi thiếu submitted_at",
    row: { workflow_status: "cancelled", cycle_submitted_at: null },
    tasks: ["executor_consolidation"],
    len: 4,
    expectedLast: { step: "executor", resultStatus: "approved" },
  },
];

for (const c of REACH_CASES) {
  test(`CLN-OPT ${c.name}`, async () => {
    reset();
    state.completedTasks = c.tasks ?? [];
    if (c.priced !== undefined) state.priced = c.priced;
    const steps = await reachableSteps(sourceRow(c.row));
    if (c.expected) assert.deepEqual(steps, c.expected);
    if (c.len) assert.equal(steps.length, c.len);
    if (c.expectedLast) assert.deepEqual(steps.at(-1), c.expectedLast);
    assert.deepEqual(
      steps.map((s) => s.step),
      STEPS.slice(0, steps.length),
      "đúng thứ tự quy trình, không bỏ bước giữa"
    );
    const taskQuery = stmt(state.queries, /FROM quotation_tasks/);
    assert.deepEqual(taskQuery.params, [CYCLE], "chỉ xét task của chu kỳ hiện tại");
  });
}

test("CLN-OPT kết quả executor tính theo dữ liệu của đúng báo giá nguồn", async () => {
  reset();
  await reachableSteps(sourceRow({ workflow_status: "approved" }));
  assert.deepEqual(stmt(state.queries, /FROM quotation_line_execution/).params, [SOURCE_CODE]);
});

// ——— cloneThroughStep: lỗi trước khi ghi ———

test("CLN-ERR nguồn nháp → 404 NOT_FOUND, không truy vấn, không ghi", async () => {
  reset();
  const res = await cloneThroughStep(adminEvent(), sourceRow({ workflow_status: "draft" }), { step: "sales_draft" });
  assert.equal(res.statusCode, 404);
  assert.equal(errorOf(res).code, "NOT_FOUND");
  assert.equal(state.queries.length, 0);
  assert.equal(state.txn.length, 0);
});

for (const step of [undefined, null, "", "director", "SALES_DRAFT"]) {
  test(`CLN-ERR step không hợp lệ (${JSON.stringify(step)}) → 400, không ghi`, async () => {
    reset();
    const res = await cloneThroughStep(adminEvent(), sourceRow(), { step });
    assert.equal(res.statusCode, 400);
    assert.equal(errorOf(res).code, "VALIDATION_ERROR");
    assert.equal(state.txn.length, 0);
    assert.equal(state.queries.length, 0);
  });
}

for (const [status, step] of [
  ["qa_rnd_review", "qa_rnd"],
  ["qa_rnd_review", "executor"],
  ["executor_consolidation", "executor"],
]) {
  test(`CLN-409 nguồn ${status} chưa qua bước ${step} → 409, không cấp mã, không ghi`, async () => {
    reset();
    const res = await cloneThroughStep(adminEvent(), sourceRow({ workflow_status: status }), { step });
    assert.equal(res.statusCode, 409);
    assert.equal(errorOf(res).code, "CONFLICT");
    assert.equal(state.txn.length, 0);
    assert.ok(!state.queries.some((q) => /next_quotation_code/.test(q.text)));
  });
}

test("CLN-409 khách không còn → 409 CONFLICT, không ghi", async () => {
  reset();
  state.customerAlive = false;
  const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "executor" });
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).message, "Customer or contact no longer exists.");
  assert.equal(state.txn.length, 0);
});

test("CLN-409 liên hệ không còn (hoặc không thuộc khách) → 409, không ghi", async () => {
  reset();
  state.contactAlive = false;
  const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "sales_submitted" });
  assert.equal(res.statusCode, 409);
  assert.equal(state.txn.length, 0);
});

test("CLN-409 snapshot nguồn không còn trỏ về khách sống (source_customer_id NULL) → 409", async () => {
  reset();
  state.snapCustomerSource = null;
  const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "sales_draft" });
  assert.equal(res.statusCode, 409);
  assert.equal(state.txn.length, 0);
});

test("CLN-409 snapshot liên hệ nguồn không còn trỏ về liên hệ sống → 409", async () => {
  reset();
  state.snapContactSource = null;
  const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "sales_draft" });
  assert.equal(res.statusCode, 409);
  assert.equal(state.txn.length, 0);
});

test("CLN-409 Sales chủ mất quan hệ khách → 409, tra quan hệ đúng (khách sống, Sales chủ), không ghi", async () => {
  reset();
  state.relationActive = false;
  const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "executor" });
  assert.equal(res.statusCode, 409);
  assert.equal(errorOf(res).code, "CONFLICT");
  assert.deepEqual(stmt(state.queries, /customer_sales_relations/).params, [LIVE_CUST, OWNER]);
  assert.equal(state.txn.length, 0);
  assert.ok(!state.queries.some((q) => /next_quotation_code/.test(q.text)));
});

test("CLN-LIVE nguồn có id sống trực tiếp (cancelled từ nháp gửi lại không có snapshot) → không tra snapshot", async () => {
  reset();
  const res = await cloneThroughStep(
    adminEvent(),
    sourceRow({
      workflow_status: "cancelled",
      cycle_submitted_at: null,
      customer_id: CUST,
      contact_id: CONT,
      customer_snapshot_id: null,
      contact_snapshot_id: null,
    }),
    { step: "sales_draft" }
  );
  assert.equal(res.statusCode, undefined, "thành công trả chi tiết");
  assert.ok(!state.queries.some((q) => /_snapshot WHERE id/.test(q.text)));
  assert.deepEqual(stmt(state.queries, /SELECT id FROM customers/).params, [CUST]);
  assert.deepEqual(stmt(state.queries, /SELECT id FROM customer_contacts/).params, [CONT, CUST]);
});

// ——— cloneThroughStep: thành công theo từng bước ———

async function run(step, rowExtra = {}) {
  const row = sourceRow(rowExtra);
  const res = await cloneThroughStep(adminEvent(), row, { step });
  assert.equal(state.txn.length, 1, "đúng một transaction");
  return { res, calls: state.txn[0] };
}

const PARAM_RE = /\$(\d+)/g;

test("CLN-SQL mọi câu: tham số khớp placeholder (không thừa, không thiếu, không bỏ số)", async () => {
  for (const [step, status, priced] of [
    ["sales_draft", "closed", 1],
    ["sales_submitted", "closed", 1],
    ["qa_rnd", "closed", 1],
    ["executor", "approved", 1],
    ["executor", "rejected", 0],
  ]) {
    reset();
    state.priced = priced;
    const { calls } = await run(step, { workflow_status: status });
    for (const c of calls) {
      const used = [...new Set([...c.text.matchAll(PARAM_RE)].map((m) => Number(m[1])))].sort((a, b) => a - b);
      assert.deepEqual(
        used,
        c.params.map((_, i) => i + 1),
        `${step}/${status}: ${c.text.trim().slice(0, 60)}…`
      );
    }
  }
});

test("CLN-SQL nguồn không bị sửa: không DELETE, mọi UPDATE/INSERT nhắm vào mã mới", async () => {
  for (const step of STEPS) {
    reset();
    const { calls } = await run(step);
    for (const c of calls) {
      assert.ok(!/\bDELETE\b/i.test(c.text), "không xóa gì");
      if (/^\s*UPDATE/i.test(c.text)) assert.match(c.text, /t\.quotation_code = \$1|t\.workflow_cycle_id = |q\.quotation_code = \$1/);
    }
    assert.ok(!state.queries.some((q) => q.params?.includes(NEW_CODE) && /UPDATE quotations/.test(q.text)));
  }
});

test("CLN-CODE mã mới cấp cho Sales chủ, XXX lấy từ mã nguồn; mã nguồn cũ → để DB điền 000", async () => {
  reset();
  await run("sales_draft");
  assert.deepEqual(stmt(state.queries, /next_quotation_code/).params, [OWNER, "123"]);

  reset();
  await cloneThroughStep(adminEvent(), sourceRow({ quotation_code: "BG-000123" }), { step: "sales_draft" });
  assert.deepEqual(stmt(state.queries, /next_quotation_code/).params, [OWNER, ""]);
});

test("CLN-RET trả chi tiết bản sao đọc lại theo mã mới", async () => {
  reset();
  const { res } = await run("sales_submitted");
  assert.equal(res.quotation.code, NEW_CODE);
  assert.deepEqual(stmt(state.queries, /FROM quotations q\b/).params, [NEW_CODE]);
});

const HEADER_PARAMS = (status) => [
  NEW_CODE, // $1
  OWNER, // $2 bản sao thuộc Sales chủ
  ADMIN, // $3 created_by = ADMIN
  status, // $4
  LIVE_CUST, // $5 khách sống
  LIVE_CONT, // $6
  ADMIN, // $7 captured_by
  SOURCE_CODE, // $8..$15 ảnh chụp nguồn
  OWNER,
  "closed",
  "won",
  null,
  null,
  SNAP_CUST,
  SNAP_CONT,
];

test("CLN-STEP sales_draft → draft: id khách/liên hệ sống, không snapshot khách, chỉ dữ liệu Sales", async () => {
  reset();
  const { calls } = await run("sales_draft");
  const header = calls[0];
  assert.match(header.text, /INSERT INTO quotation_source_snapshot/);
  assert.match(header.text, /INSERT INTO quotations/);
  assert.doesNotMatch(header.text, /quotation_customer_snapshot|quotation_contact_snapshot/);
  assert.deepEqual(header.params, HEADER_PARAMS("draft"));

  const cycle = stmt(calls, /INSERT INTO workflow_cycles/);
  assert.doesNotMatch(cycle.text, /submitted_at/);
  assert.deepEqual(cycle.params, [NEW_CODE]);

  assert.ok(stmt(calls, /INSERT INTO quotation_sales_data/));
  assert.ok(stmt(calls, /INSERT INTO quotation_line_items \(/));
  assert.ok(stmt(calls, /INSERT INTO quotation_line_items_sales/));
  // Hàng QA / R&D / execution / 7 bản in rỗng cho mọi dòng, không chép dữ liệu.
  for (const table of ["quotation_line_execution", "quotation_line_items_qa", "quotation_line_items_rnd"]) {
    assert.ok(stmt(calls, new RegExp(`INSERT INTO ${table} \\(quotation_code, line_number\\)`)), table);
  }
  assert.match(stmt(calls, /INSERT INTO quotation_line_items_rnd_print_plates/).text, /generate_series\(1, 7\)/);
  assert.ok(stmt(calls, /INSERT INTO quotation_executor_consolidation/));
  assert.equal(stmtsOf(calls, /^\s*UPDATE (quotation_line|quotation_executor)/).length, 0, "không chép QA/R&D/EXECUTOR");

  const tasks = stmtsOf(calls, /INSERT INTO quotation_tasks/);
  assert.equal(tasks.length, 1);
  assert.match(tasks[0].text, /'sales_draft'::task_type_enum, 'in_progress'/);
  assert.doesNotMatch(tasks[0].text, /sla_/);
  assert.deepEqual(tasks[0].params, [NEW_CODE]);

  // Bảng event append-only (trigger 012 chặn DELETE): nháp có event không xóa được → bản sao draft không ghi event.
  assert.equal(stmtsOf(calls, /quotation_workflow_events/).length, 0, "sales_draft không ghi event clone");
});

for (const [step, status] of [
  ["sales_submitted", "qa_rnd_review"],
  ["qa_rnd", "executor_consolidation"],
  ["executor", "approved"],
]) {
  test(`CLN-EVT step ${step} ghi đúng một event clone (from NULL, to ${status})`, async () => {
    reset();
    const { calls } = await run(step, { workflow_status: "approved" });
    const events = stmtsOf(calls, /INSERT INTO quotation_workflow_events/);
    assert.equal(events.length, 1);
    assert.match(events[0].text, /NULL, \$2::workflow_status_enum, 'clone'::workflow_action_type_enum/);
    assert.deepEqual(events[0].params, [NEW_CODE, status, ADMIN, "ADMIN"]);
  });
}

test("CLN-STEP sales_submitted → qa_rnd_review: snapshot khách/liên hệ, submitted_at, task qa_rnd_review + SLA từ lúc clone", async () => {
  reset();
  const { calls } = await run("sales_submitted");
  const header = calls[0];
  assert.match(header.text, /INSERT INTO quotation_customer_snapshot/);
  assert.match(header.text, /INSERT INTO quotation_contact_snapshot/);
  assert.match(header.text, /NULL::uuid, NULL::uuid, cust_snap\.id, cont_snap\.id/, "rời nháp: id sống NULL + hai snapshot");
  assert.deepEqual(header.params, HEADER_PARAMS("qa_rnd_review"));

  const cycle = stmt(calls, /INSERT INTO workflow_cycles/);
  assert.match(cycle.text, /submitted_at, submitted_by\)\s+VALUES \(\$1, 1, 'new'::cycle_type_enum, now\(\), \$2\)/);
  assert.deepEqual(cycle.params, [NEW_CODE, ADMIN]);

  assert.equal(stmtsOf(calls, /^\s*UPDATE (quotation_line|quotation_executor)/).length, 0, "chưa chép QA/R&D");

  const tasks = stmtsOf(calls, /INSERT INTO quotation_tasks/);
  assert.equal(tasks.length, 2);
  assert.match(tasks[0].text, /'sales_draft'::task_type_enum, 'completed'::task_status_enum, now\(\), now\(\)/);
  assert.deepEqual(tasks[0].params, [NEW_CODE]);
  assert.match(tasks[1].text, /public\.sla_task_hours\(\$2::task_type_enum, 'new'::cycle_type_enum, now\(\)\)/);
  assert.match(tasks[1].text, /sla\.duration_hours, sla\.configuration_id, now\(\), now\(\) \+/);
  assert.deepEqual(tasks[1].params, [NEW_CODE, "qa_rnd_review"]);

  assert.deepEqual(stmt(calls, /INSERT INTO quotation_workflow_events/).params, [NEW_CODE, "qa_rnd_review", ADMIN, "ADMIN"]);
});

test("CLN-STEP qa_rnd → executor_consolidation: chép QA, R&D, bản in; task executor_consolidation + SLA", async () => {
  reset();
  const { calls } = await run("qa_rnd");
  assert.deepEqual(calls[0].params, HEADER_PARAMS("executor_consolidation"));

  const qa = stmt(calls, /^\s*UPDATE quotation_line_items_qa t SET/);
  assert.match(qa.text, /run_qa_note = s\.run_qa_note/);
  assert.match(qa.text, /run_paper_structures = s\.run_paper_structures/);
  assert.deepEqual(qa.params, [NEW_CODE, SOURCE_CODE]);
  const rnd = stmt(calls, /^\s*UPDATE quotation_line_items_rnd t SET/);
  assert.match(rnd.text, /pallet_wrap_rounds = s\.pallet_wrap_rounds/);
  assert.match(rnd.text, /printing_plate_cost = s\.printing_plate_cost/);
  assert.deepEqual(rnd.params, [NEW_CODE, SOURCE_CODE]);
  const plates = stmt(calls, /^\s*UPDATE quotation_line_items_rnd_print_plates t SET/);
  assert.match(plates.text, /color_system = s\.color_system/);
  assert.match(plates.text, /s\.plate_no = t\.plate_no/);
  assert.deepEqual(plates.params, [NEW_CODE, SOURCE_CODE]);

  // EXECUTOR chưa chép
  assert.equal(stmtsOf(calls, /UPDATE quotation_line_execution|UPDATE quotation_executor_consolidation/).length, 0);

  const tasks = stmtsOf(calls, /INSERT INTO quotation_tasks/);
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks[1].params, [NEW_CODE, "executor_consolidation"]);
  assert.match(tasks[1].text, /sla_task_hours/);
  assert.deepEqual(stmt(calls, /INSERT INTO quotation_workflow_events/).params, [NEW_CODE, "executor_consolidation", ADMIN, "ADMIN"]);
});

for (const [label, status, priced, result, hours] of [
  ["approved", "approved", 3, "approved", 24],
  ["rejected", "rejected", 0, "rejected", 2],
  ["đã đóng (closed) có ≥1 SKU có giá", "closed", 1, "approved", 24],
]) {
  test(`CLN-STEP executor (${label}) → ${result}: chép EXECUTOR, task sales_closing ${hours} giờ`, async () => {
    reset();
    state.priced = priced;
    const { calls } = await run("executor", { workflow_status: status });
    assert.deepEqual(calls[0].params, HEADER_PARAMS(result).map((v, i) => (i === 9 ? status : v)));

    assert.ok(stmt(calls, /^\s*UPDATE quotation_line_items_qa t SET/), "QA/R&D cộng dồn");
    assert.ok(stmt(calls, /^\s*UPDATE quotation_line_items_rnd t SET/));
    const exec = stmt(calls, /^\s*UPDATE quotation_line_execution t SET/);
    assert.match(exec.text, /unit_price = s\.unit_price, line_remark = s\.line_remark/);
    assert.match(exec.text, /executor_rejected = s\.executor_rejected, executor_rejection_reason = s\.executor_rejection_reason/);
    assert.doesNotMatch(exec.text, /sales_won|sales_actual_unit_price|sales_lost_reason/, "kết quả Sales chốt không chép");
    assert.deepEqual(exec.params, [NEW_CODE, SOURCE_CODE]);
    const cons = stmt(calls, /^\s*UPDATE quotation_executor_consolidation t SET/);
    assert.match(cons.text, /delivery_terms = s\.delivery_terms/);
    assert.match(cons.text, /vat_rate = s\.vat_rate/);
    assert.deepEqual(cons.params, [NEW_CODE, CYCLE], "nguồn: chu kỳ hiện tại của nguồn");

    const tasks = stmtsOf(calls, /INSERT INTO quotation_tasks/);
    assert.equal(tasks.length, 2);
    assert.match(tasks[1].text, /'sales_closing'::task_type_enum, 'in_progress'::task_status_enum/);
    assert.doesNotMatch(tasks[1].text, /sla_task_hours/, "SLA cố định, không lấy từ cấu hình Admin");
    assert.deepEqual(tasks[1].params, [NEW_CODE, hours]);

    const event = stmt(calls, /INSERT INTO quotation_workflow_events/);
    assert.deepEqual(event.params, [NEW_CODE, result, ADMIN, "ADMIN"]);
  });
}

test("CLN-STEP dữ liệu Sales chép từ chu kỳ hiện tại của nguồn", async () => {
  for (const step of STEPS) {
    reset();
    const { calls } = await run(step);
    assert.deepEqual(stmt(calls, /INSERT INTO quotation_sales_data/).params, [NEW_CODE, CYCLE], step);
    assert.deepEqual(stmt(calls, /INSERT INTO quotation_line_items \(/).params, [NEW_CODE, SOURCE_CODE], step);
    assert.deepEqual(stmt(calls, /INSERT INTO quotation_line_items_sales/).params, [NEW_CODE, SOURCE_CODE], step);
  }
});

test("CLN-STEP nguồn cancelled từ nháp gửi lại, clone sales_draft → bản nháp mới", async () => {
  reset();
  const { calls } = await run("sales_draft", {
    workflow_status: "cancelled",
    business_outcome: "not_updated",
    cycle_submitted_at: null,
  });
  assert.equal(calls[0].params[3], "draft");
  assert.equal(calls[0].params[9], "cancelled", "ảnh chụp nguồn ghi đúng trạng thái nguồn");
  assert.equal(calls[0].params[10], "not_updated");
});

test("CLN-ACTOR created_by/actor cắt username theo captureUsername (≤ 256 ký tự)", async () => {
  reset();
  const long = "a".repeat(300) + "@example.com";
  await cloneThroughStep({ __principal: { role: "ADMIN", username: long, groups: ["ADMIN"] } }, sourceRow(), { step: "sales_submitted" });
  const header = state.txn[0][0];
  assert.equal(header.params[2].length, 256);
  assert.equal(header.params[6].length, 256);
  assert.equal(stmt(state.txn[0], /INSERT INTO quotation_workflow_events/).params[2], long, "event ghi username gốc như các event khác");
});

// ——— File đính kèm đi theo bước (2026-12-18) ———

const att = (line_number, section, attachment) => ({
  line_number,
  section,
  attachment,
  mime_type: "application/pdf",
  file_size_bytes: "2048",
});

const SECTIONS_BY_STEP = {
  sales_draft: ["sales"],
  sales_submitted: ["sales"],
  qa_rnd: ["sales", "rnd"],
  executor: ["sales", "rnd", "executor_consolidation"],
};

for (const step of STEPS) {
  test(`CLN-ATT step ${step}: chỉ hỏi file thuộc section ${SECTIONS_BY_STEP[step].join(" + ")}, của mã nguồn`, async () => {
    reset();
    await run(step);
    const q = stmt(state.queries, /FROM quotation_attachments/);
    assert.deepEqual(q.params, [SOURCE_CODE, SECTIONS_BY_STEP[step]]);
    assert.match(q.text, /deleted_at IS NULL/);
  });
}

test("CLN-ATT nguồn không có file → không gọi Lambda s3, không ghi quotation_attachments", async () => {
  for (const step of STEPS) {
    reset();
    const { calls } = await run(step);
    assert.equal(state.invokes.length, 0, step);
    assert.ok(!calls.some((c) => /quotation_attachments/.test(c.text)), step);
  }
});

test("CLN-ATT có file → chép S3 sang mã MỚI TRƯỚC khi mở transaction, rồi ghi dòng quotation_attachments cùng transaction", async () => {
  reset();
  state.attachments = [att(1, "sales", "a.pdf"), att(2, "rnd", "b.pdf")];
  const { calls } = await run("qa_rnd");
  assert.deepEqual(state.order, ["s3", "txn"]);
  assert.deepEqual(state.invokes, [
    {
      source: "inla.quotation",
      action: "copyQuotationObjects",
      sourceCode: SOURCE_CODE,
      targetCode: NEW_CODE,
      files: [
        { lineNumber: 1, section: "sales", fileName: "a.pdf" },
        { lineNumber: 2, section: "rnd", fileName: "b.pdf" },
      ],
    },
  ]);
  const insert = stmt(calls, /^INSERT INTO quotation_attachments/);
  assert.deepEqual(insert.params, [
    NEW_CODE,
    ADMIN, // uploaded_by = người clone
    [1, 2],
    ["sales", "rnd"],
    ["a.pdf", "b.pdf"],
    [`quotations/${NEW_CODE}/1/sales/a.pdf`, `quotations/${NEW_CODE}/2/rnd/b.pdf`],
    ["application/pdf", "application/pdf"],
    ["2048", "2048"],
  ]);
});

test("CLN-ATT dòng file ghi SAU dòng hàng (FK) và TRƯỚC các hàng con rỗng; không tạo thêm statement khi nguồn không có file", async () => {
  reset();
  const base = (await run("executor")).calls.length;
  reset();
  state.attachments = [att(1, "sales", "a.pdf")];
  const { calls } = await run("executor");
  assert.equal(calls.length, base + 1);
  const idx = (re) => calls.findIndex((c) => re.test(c.text));
  assert.ok(idx(/INSERT INTO quotation_line_items_sales/) < idx(/^INSERT INTO quotation_attachments/));
  assert.ok(idx(/^INSERT INTO quotation_attachments/) < idx(/INSERT INTO quotation_line_execution/));
});

test("CLN-ATT step sales_draft (bản sao còn là nháp) vẫn chép file Sales và không ghi event", async () => {
  reset();
  state.attachments = [att(1, "sales", "a.pdf")];
  const { calls } = await run("sales_draft");
  assert.equal(state.invokes.length, 1);
  assert.ok(stmt(calls, /^INSERT INTO quotation_attachments/));
  assert.ok(!stmt(calls, /INSERT INTO quotation_workflow_events/));
});

test("CLN-ATT S3 lỗi → 500, không mở transaction (không tạo bản sao), nguồn không bị đụng", async () => {
  for (const arrange of [
    () => (state.invokeError = new Error("throttled")),
    () => (state.invokeResult = { FunctionError: "Unhandled", Payload: Buffer.from("{}") }),
    () => (state.invokeResult = { Payload: Buffer.from('{"ok":false,"error":"VALIDATION_ERROR"}') }),
  ]) {
    reset();
    state.attachments = [att(1, "sales", "a.pdf")];
    arrange();
    const log = console.error;
    console.error = () => {};
    try {
      const res = await cloneThroughStep(adminEvent(), sourceRow(), { step: "executor" });
      assert.equal(res.statusCode, 500);
      assert.equal(errorOf(res).code, "INTERNAL_ERROR");
      assert.equal(state.txn.length, 0);
    } finally {
      console.error = log;
    }
  }
});

test("CLN-ATT DB lỗi sau khi đã chép S3 → lỗi gốc được ném lại và có log mã mới để dọn object mồ côi", async () => {
  reset();
  state.attachments = [att(1, "sales", "a.pdf")];
  state.txnError = new Error("deadlock");
  const logs = [];
  const log = console.error;
  console.error = (line) => logs.push(JSON.parse(line));
  try {
    await assert.rejects(cloneThroughStep(adminEvent(), sourceRow(), { step: "qa_rnd" }), /deadlock/);
  } finally {
    console.error = log;
  }
  assert.equal(state.invokes.length, 1);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].targetCode, NEW_CODE);
});
