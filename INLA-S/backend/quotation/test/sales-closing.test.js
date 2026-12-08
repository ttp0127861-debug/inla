const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/* QUO-13 — Sales chốt kết quả (`POST /quotations/{code}/close`, `059`). DB giả: ghi lại câu lệnh, không chạy SQL. */
const state = { lines: [], task: null, statements: [], closedRows: [{ quotation_code: "QUO-261201-963-01" }], queries: [] };
const inlaDb = {
  async query(sql) {
    state.queries.push(sql);
    if (/FROM quotation_tasks/.test(sql)) return { rows: state.task ? [state.task] : [] };
    if (/COALESCE\(ex.executor_rejected, false\)/.test(sql)) return { rows: state.lines };
    if (/FROM quotation_executor_consolidation/.test(sql)) return { rows: [] };
    if (/FROM quotation_line_items li/.test(sql)) return { rows: [] };
    return { rows: [{ quotation_code: "QUO-261201-963-01", workflow_status: "closed", sales_owner_username: "owner@example.com" }] };
  },
  async runWithRequestContext(_event, build) {
    const stmts = build({ query: (sql, params) => ({ sql, params }) });
    state.statements = stmts;
    return [{ rows: state.closedRows }];
  },
  isDatabaseConfigured: () => true,
};
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "inla-s-db") return inlaDb;
  if (id === "@aws-sdk/client-cognito-identity-provider") {
    return { CognitoIdentityProviderClient: class {}, GetUserCommand: class {} };
  }
  return original.apply(this, arguments);
};

const { closeQuotation, evaluateApprovedClose } = require("../src/services/closing");
const { completeTask, startTask } = require("../src/services/tasks");
const { inboxTaskTypes, inboxScope, TASK_SCOPES } = require("../src/services/taskInbox");
const { salesClosingHours, TASK_TYPES } = require("../src/services/sla");
const { mapLineItemSummaryRow } = require("../src/services/mappers");
const quotationHandlers = require("../src/handlers/quotations");

const event = (role = "SALES", username = "owner@example.com") => ({ __principal: { role, username, groups: [role] } });
const row = (status) => ({
  quotation_code: "QUO-261201-963-01",
  workflow_status: status,
  current_cycle_id: "c1",
  cycle_type: "new",
  sales_owner_username: "owner@example.com",
});
const openTask = { id: "t-close", task_status: "in_progress", sla_started_at: null, sla_deadline_at: null };

function reset({ lines = [], task = openTask, closedRows } = {}) {
  state.lines = lines;
  state.task = task;
  state.statements = [];
  state.queries = [];
  state.closedRows = closedRows ?? [{ quotation_code: "QUO-261201-963-01" }];
}
const priced = (n) => ({ line_number: n, executor_rejected: false });
const rejected = (n) => ({ line_number: n, executor_rejected: true });
const LINES = [
  { lineNumber: 1, executorRejected: false },
  { lineNumber: 2, executorRejected: true },
  { lineNumber: 3, executorRejected: false },
];
const message = (res) => JSON.parse(res.body).error.message;

test("SLA task Sales chốt: approved 24 giờ, rejected 2 giờ; sales_closing là task type", () => {
  assert.equal(salesClosingHours("approved"), 24);
  assert.equal(salesClosingHours("rejected"), 2);
  // SLA cố định, không thuộc cấu hình Admin (`sla_configurations` chỉ có 2 loại task).
  assert.ok(!TASK_TYPES.includes("sales_closing"));
});

test("hộp việc: SALES thấy sales_draft + sales_closing; approved/rejected là trạng thái có việc; ADMIN chỉ đọc", () => {
  assert.deepEqual(inboxTaskTypes(event("SALES")), ["sales_draft", "sales_closing"]);
  assert.deepEqual(TASK_SCOPES.SALES.workflowStatuses, ["draft", "approved", "rejected"]);
  assert.ok(!TASK_SCOPES.SALES.workflowStatuses.includes("closed"));
  assert.deepEqual(inboxTaskTypes(event("EXECUTOR")), ["executor_consolidation"]);
  assert.equal(inboxScope(event("ADMIN")).mode, "quotations");
});

test("approved: SKU có giá chốt won (giá > 0) hoặc lost (lý do); có SKU won → outcome won", () => {
  const out = evaluateApprovedClose(
    {
      lineItems: [
        { lineNumber: 3, won: false, lostReason: "  Khách chọn NCC khác \n" },
        { lineNumber: 1, won: true, actualUnitPrice: 5100 },
      ],
    },
    LINES
  );
  assert.equal(out.error, undefined);
  assert.equal(out.outcome, "won");
  assert.deepEqual(out.results, [
    { lineNumber: 1, won: true, actualUnitPrice: 5100, lostReason: null },
    { lineNumber: 3, won: false, actualUnitPrice: null, lostReason: "Khách chọn NCC khác" },
  ]);
});

test("approved: mọi SKU lost → outcome lost", () => {
  const out = evaluateApprovedClose(
    { lineItems: [{ lineNumber: 1, won: false, lostReason: "a" }, { lineNumber: 3, won: false, lostReason: "b" }] },
    LINES
  );
  assert.equal(out.outcome, "lost");
});

test("approved: sai tập dòng / kiểu → 400 một câu", () => {
  const cases = [
    [null, "Invalid body."],
    [{}, "lineItems must be an array."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1 }] }, "lineItems is missing lineNumber 3."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1 }, { lineNumber: 3, won: true, actualUnitPrice: 1 }, { lineNumber: 9, won: true, actualUnitPrice: 1 }] }, "lineItems references unknown lineNumber 9."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1 }, { lineNumber: 2, won: true, actualUnitPrice: 1 }, { lineNumber: 3, won: true, actualUnitPrice: 1 }] }, "lineNumber 2 was rejected by EXECUTOR and has no result."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1 }, { lineNumber: 1, won: true, actualUnitPrice: 1 }, { lineNumber: 3, won: true, actualUnitPrice: 1 }] }, "Duplicate lineNumber 1 in lineItems."],
    [{ lineItems: [{ lineNumber: 1, won: "yes" }] }, "Invalid lineItems[0].won."],
    [{ lineItems: [{ lineNumber: 1 }] }, "Invalid lineItems[0].won."],
    [{ lineItems: [{ lineNumber: "1", won: true }] }, "Invalid lineItems[0].lineNumber."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: "5000" }] }, "Invalid lineItems[0].actualUnitPrice."],
    [{ lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1e16 }] }, "Invalid lineItems[0].actualUnitPrice."],
    [{ lineItems: [{ lineNumber: 1, won: false, lostReason: 5 }] }, "Invalid lineItems[0].lostReason."],
  ];
  for (const [body, expected] of cases) {
    const out = evaluateApprovedClose(body, LINES);
    assert.equal(out.error?.statusCode, 400, JSON.stringify(body));
    assert.equal(message(out.error), expected, JSON.stringify(body));
  }
});

test("approved: lỗi luật → 400 liệt kê mọi lỗi theo thứ tự dòng; biên 4000 ký tự", () => {
  const lines = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ lineNumber: n, executorRejected: false }));
  const out = evaluateApprovedClose(
    {
      lineItems: [
        { lineNumber: 7, won: false, lostReason: "x".repeat(4000) },
        { lineNumber: 1, won: true },
        { lineNumber: 2, won: true, actualUnitPrice: 0 },
        { lineNumber: 3, won: true, actualUnitPrice: -5, lostReason: "thừa" },
        { lineNumber: 4, won: false, lostReason: "   " },
        { lineNumber: 5, won: false, lostReason: "x".repeat(4001) },
        { lineNumber: 6, won: false, lostReason: "ok", actualUnitPrice: 100 },
      ],
    },
    lines
  );
  assert.deepEqual(message(out.error).split("\n"), [
    "Dòng 1 — Nhập giá bán thực tế",
    "Dòng 2 — Giá bán thực tế phải lớn hơn 0",
    "Dòng 3 — Giá bán thực tế phải lớn hơn 0",
    "Dòng 4 — Nhập lý do lost",
    "Dòng 5 — Lý do lost tối đa 4000 ký tự",
    "Dòng 6 — SKU lost không được có giá bán thực tế",
  ]);
  const wonWithReason = evaluateApprovedClose(
    { lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 1, lostReason: "x" }, { lineNumber: 3, won: true, actualUnitPrice: 1 }] },
    LINES
  );
  assert.equal(message(wonWithReason.error), "Dòng 1 — SKU won không được có lý do lost");
});

test("approved: SKU won phải có giá bán thực tế ≥ đơn giá EXECUTOR của SKU đó (bằng thì hợp lệ)", () => {
  const lines = [
    { lineNumber: 1, executorRejected: false, unitPrice: 5200 },
    { lineNumber: 2, executorRejected: false, unitPrice: 5200 },
    { lineNumber: 3, executorRejected: false, unitPrice: 1500000 },
    { lineNumber: 4, executorRejected: false, unitPrice: 9000 },
  ];
  const out = evaluateApprovedClose(
    {
      lineItems: [
        { lineNumber: 1, won: true, actualUnitPrice: 5199.99 },
        { lineNumber: 2, won: true, actualUnitPrice: 5200 },
        { lineNumber: 3, won: true, actualUnitPrice: 1000000 },
        { lineNumber: 4, won: false, lostReason: "Giá cao" },
      ],
    },
    lines
  );
  assert.deepEqual(message(out.error).split("\n"), [
    "Dòng 1 — Giá bán thực tế phải ≥ đơn giá được duyệt. (5.200 VNĐ)",
    "Dòng 3 — Giá bán thực tế phải ≥ đơn giá được duyệt. (1.500.000 VNĐ)",
  ]);
  const ok = evaluateApprovedClose(
    { lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 5200 }, { lineNumber: 2, won: true, actualUnitPrice: 6000 }, { lineNumber: 3, won: false, lostReason: "x" }, { lineNumber: 4, won: false, lostReason: "x" }] },
    lines
  );
  assert.equal(ok.error, undefined);
  assert.equal(ok.outcome, "won");
});

test("close approved: đơn giá EXECUTOR đọc từ DB (numeric dạng chuỗi) → giá thấp hơn bị 400, không ghi gì", async () => {
  reset({ lines: [{ line_number: 1, executor_rejected: false, unit_price: "5200.00" }] });
  const res = await closeQuotation(event(), row("approved"), {
    lineItems: [{ lineNumber: 1, won: true, actualUnitPrice: 5100 }],
  });
  assert.equal(res.statusCode, 400);
  assert.equal(message(res), "Dòng 1 — Giá bán thực tế phải ≥ đơn giá được duyệt. (5.200 VNĐ)");
  assert.equal(state.statements.length, 0);
});

test("close approved: một câu lệnh → closed + outcome won, ghi kết quả SKU, đóng task, sự kiện task_complete + close", async () => {
  reset({ lines: [priced(1), rejected(2), priced(3)] });
  const res = await closeQuotation(event(), row("approved"), {
    lineItems: [
      { lineNumber: 1, won: true, actualUnitPrice: 5100 },
      { lineNumber: 3, won: false, lostReason: "Giá cao" },
    ],
  });
  assert.equal(res.statusCode, undefined);
  assert.equal(state.statements.length, 1);
  const { sql, params } = state.statements[0];
  assert.match(sql, /workflow_status = 'closed'::workflow_status_enum/);
  assert.match(sql, /q\.workflow_status = \$2::workflow_status_enum/);
  assert.match(sql, /UPDATE quotation_line_execution/);
  assert.match(sql, /'task_complete'::workflow_action_type_enum/);
  assert.match(sql, /'close'::workflow_action_type_enum/);
  assert.match(sql, /task_status = 'completed'::task_status_enum/);
  assert.equal(params[1], "approved");
  assert.equal(params[2], "won");
  assert.deepEqual(params[3], [1, 3]);
  assert.deepEqual(params[4], [true, false]);
  assert.deepEqual(params[5], [5100, null]);
  assert.deepEqual(params[6], [null, "Giá cao"]);
  assert.equal(params[8], "t-close");
  assert.equal(params[10], "owner@example.com");
  assert.equal(params[11], "SALES");
});

test("close approved: lỗi → 400, không ghi gì", async () => {
  reset({ lines: [priced(1)] });
  const res = await closeQuotation(event(), row("approved"), { lineItems: [{ lineNumber: 1, won: true }] });
  assert.equal(res.statusCode, 400);
  assert.equal(state.statements.length, 0);
});

test("close rejected: không nhập gì, outcome giữ nguyên (not_updated); lineItems khác rỗng → 400", async () => {
  reset();
  const res = await closeQuotation(event(), row("rejected"), undefined);
  assert.equal(res.statusCode, undefined);
  const { params } = state.statements[0];
  assert.equal(params[1], "rejected");
  assert.equal(params[2], null, "COALESCE giữ business_outcome");
  assert.deepEqual(params[3], []);
  for (const body of [{}, { lineItems: [] }]) {
    reset();
    assert.equal((await closeQuotation(event(), row("rejected"), body)).statusCode, undefined);
  }
  reset();
  const bad = await closeQuotation(event(), row("rejected"), { lineItems: [{ lineNumber: 1, won: true }] });
  assert.equal(bad.statusCode, 400);
  assert.equal(state.statements.length, 0);
});

test("close: trạng thái khác approved/rejected → 409; task không mở → 409; bị chốt song song → 409", async () => {
  for (const status of ["draft", "qa_rnd_review", "executor_consolidation", "closed", "cancelled"]) {
    reset();
    const res = await closeQuotation(event(), row(status), {});
    assert.equal(res.statusCode, 409, status);
  }
  for (const task of [null, { ...openTask, task_status: "completed" }]) {
    reset({ task });
    assert.equal((await closeQuotation(event(), row("rejected"), {})).statusCode, 409);
    assert.equal(state.statements.length, 0);
  }
  reset({ closedRows: [] });
  assert.equal((await closeQuotation(event(), row("rejected"), {})).statusCode, 409);
});

test("route: chỉ SALES (ADMIN, EXECUTOR… → 403); PATCH business-outcome đã bỏ", async () => {
  for (const role of ["ADMIN", "EXECUTOR", "QA", "R&D", "DIRECTOR", "ACCOUNTING"]) {
    const res = await quotationHandlers.close({
      ...event(role),
      requestContext: { authorizer: { jwt: { claims: { sub: "u", "cognito:groups": role } } } },
      pathParameters: { code: "QUO-261201-963-01" },
      body: "{}",
    });
    assert.equal(res.statusCode, 403, role);
  }
  assert.equal(quotationHandlers.patchOutcome, undefined);
  const src = require("node:fs").readFileSync(require.resolve("../src/index.js"), "utf8");
  assert.match(src, /"POST \/quotations\/\{code\}\/close"/);
  assert.doesNotMatch(src, /business-outcome/);
});

test("task sales_closing không start / complete qua route task chung → 409", async () => {
  assert.equal((await completeTask(event(), row("approved"), "sales_closing")).statusCode, 409);
  assert.equal((await startTask(event(), row("approved"), "sales_closing")).statusCode, 409);
});

test("landing: mỗi SKU có closingData (giá EXECUTOR, từ chối, kết quả Sales)", () => {
  const mapped = mapLineItemSummaryRow({
    line_number: 1,
    item_name: "A",
    flute_type: "B",
    unit_price: "5200.00",
    executor_rejected: false,
    executor_rejection_reason: null,
    line_remark: "Giao gấp",
    sales_won: true,
    sales_actual_unit_price: "5100.00",
    sales_lost_reason: null,
  });
  assert.deepEqual(mapped.closingData, {
    unitPrice: 5200,
    executorRejected: false,
    executorRejectionReason: null,
    lineRemark: "Giao gấp",
    won: true,
    actualUnitPrice: 5100,
    lostReason: null,
  });
  const open = mapLineItemSummaryRow({ line_number: 2, item_name: "B", flute_type: "C" });
  assert.equal(open.closingData.won, null);
  assert.equal(open.closingData.executorRejected, false);
  assert.equal(open.closingData.lineRemark, null);
});
