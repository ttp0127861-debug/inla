const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/*
 * GET /tasks theo role + task «Soạn nháp» `sales_draft` (061, user decision 2026-12-08).
 * DB giả: ghi lại SQL và tham số, trả dòng dựng sẵn; không chạy SQL thật.
 */
const state = { queries: [], txn: [], countTotal: 0, rows: [] };
const inlaDb = {
  async query(text, params) {
    state.queries.push({ text, params: params ? [...params] : params });
    if (/count\(\*\)::int AS total FROM filtered/.test(text)) return { rows: [{ total: state.countTotal }] };
    if (/SELECT \* FROM filtered/.test(text)) return { rows: state.rows };
    if (/FROM quotation_attachments/.test(text)) return { rows: [] }; // clone: nguồn không có file đính kèm
    // Các SELECT phụ của clone / gửi lại (snapshot nguồn, khách, liên hệ, số vòng).
    return { rows: [{ customer_id: "c1", contact_id: "k1", id: "x", n: 2 }] };
  },
  async runWithRequestContext(_event, build) {
    const calls = [];
    build({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    state.txn.push(calls);
    return [{ rows: [{ new_code: "QUO-261208-963-02", cycle_id: "c-new" }] }];
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), inlaDb);
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "./aggregate") return { buildQuotationDetail: async (row) => ({ ok: true, code: row?.code }) };
  if (id === "./access") {
    return {
      SELECT_QUOTATION: "",
      fetchQuotationRow: async (code) => ({ code }),
      appendReadScopeWhere() {},
      NON_DRAFT_READER_ROLES: new Set(["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"]),
      loadQuotationForRead: async () => ({}),
    };
  }
  return original.apply(this, arguments);
};
const { listTaskInbox, inboxScope, inboxTaskTypes, mapInboxRow } = require("../src/services/taskInbox");
const { prepareResubmit, cloneQuotation } = require("../src/services/quotations");
const { startTask, completeTask } = require("../src/services/tasks");
const { parseTaskTypeParam, parseReportFilters } = require("../src/services/validation");
const { TASK_ROLE } = require("../src/middleware/auth");
Module.prototype.require = original;

const PAGE = { page: 2, pageSize: 20, offset: 20 };

function eventFor(role, username = `${role.toLowerCase()}@example.com`, groups = [role]) {
  return { __principal: { role, username, groups } };
}

function reset() {
  state.queries = [];
  state.txn = [];
  state.countTotal = 0;
  state.rows = [];
}

function pageQuery() {
  return state.queries.find((q) => /SELECT \* FROM filtered/.test(q.text));
}

function countQuery() {
  return state.queries.find((q) => /count\(\*\)::int AS total FROM filtered/.test(q.text));
}

function baseRow(extra = {}) {
  return {
    q_code: "QUO-261208-963-01",
    sales_owner_username: "sales@example.com",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    created_at: "2026-12-08T01:00:00.000Z",
    customer_code: "KH01",
    customer_name: "Khách",
    cycle_number: 1,
    cycle_type: "new",
    task_id: "t1",
    quotation_code: "QUO-261208-963-01",
    cycle_id: "c1",
    task_type: "sales_draft",
    task_status: "in_progress",
    started_at: "2026-12-08T01:00:00.000Z",
    completed_at: null,
    sla_started_at: null,
    sla_deadline_at: null,
    sla_completed_at: null,
    sla_duration_hours: null,
    effective_sla_state: "normal",
    ...extra,
  };
}

// ——— Phạm vi theo role ———

test("SALES, QA, R&D, EXECUTOR: chế độ task; ACCOUNTING, DIRECTOR, ADMIN: chế độ báo giá; role khác: không có gì", () => {
  assert.deepEqual(inboxScope(eventFor("SALES")), {
    mode: "tasks",
    taskTypes: ["sales_draft", "sales_closing"],
    workflowStatuses: ["draft", "approved", "rejected"],
    ownerOnly: true,
  });
  for (const role of ["QA", "R&D"]) {
    assert.deepEqual(inboxScope(eventFor(role)), {
      mode: "tasks",
      taskTypes: ["qa_rnd_review"],
      workflowStatuses: ["qa_rnd_review"],
      ownerOnly: false,
    });
  }
  assert.deepEqual(inboxScope(eventFor("EXECUTOR")), {
    mode: "tasks",
    taskTypes: ["executor_consolidation"],
    workflowStatuses: ["executor_consolidation"],
    ownerOnly: false,
  });
  for (const role of ["ACCOUNTING", "DIRECTOR", "ADMIN"]) {
    assert.deepEqual(inboxScope(eventFor(role)), { mode: "quotations" }, role);
    assert.deepEqual(inboxTaskTypes(eventFor(role)), [], role);
  }
  assert.deepEqual(inboxScope(eventFor("NOBODY")), { mode: "none" });
});

test("nhiều nhóm: hợp các nhóm có việc; chỉ nhóm đọc thì chế độ báo giá", () => {
  const ae = inboxScope(eventFor("ADMIN", "x@example.com", ["ADMIN", "EXECUTOR"]));
  assert.equal(ae.mode, "tasks");
  assert.deepEqual(ae.taskTypes, ["executor_consolidation"]);
  assert.equal(ae.ownerOnly, false);
  assert.deepEqual(inboxScope(eventFor("DIRECTOR", "x@example.com", ["DIRECTOR", "SALES"])), {
    mode: "tasks",
    taskTypes: ["sales_draft", "sales_closing"],
    workflowStatuses: ["draft", "approved", "rejected"],
    ownerOnly: true,
  });
  const sr = inboxScope(eventFor("SALES", "x@example.com", ["SALES", "R&D"]));
  assert.equal(sr.mode, "tasks");
  assert.deepEqual(sr.taskTypes, ["sales_draft", "sales_closing", "qa_rnd_review"]);
  assert.equal(sr.ownerOnly, false);
  assert.equal(sr.branches.length, 2);
  assert.deepEqual(inboxScope(eventFor("ADMIN", "x@example.com", ["ADMIN", "DIRECTOR"])), { mode: "quotations" });
});

test("SALES + R&D: OR giữa hai nhóm, owner chỉ áp cho nhánh SALES", async () => {
  reset();
  await listTaskInbox(eventFor("SALES", "S@x.com", ["SALES", "R&D"]), {}, PAGE);
  const q = pageQuery();
  assert.deepEqual(q.params.slice(0, 5), [
    ["sales_draft", "sales_closing"],
    ["draft", "approved", "rejected"],
    "S@x.com",
    ["qa_rnd_review"],
    ["qa_rnd_review"],
  ]);
  assert.ok(
    q.text.includes(
      "(t.task_type = ANY($1::task_type_enum[]) AND q.workflow_status = ANY($2::workflow_status_enum[]) AND lower(q.sales_owner_username) = lower($3)) OR (t.task_type = ANY($4::task_type_enum[]) AND q.workflow_status = ANY($5::workflow_status_enum[]))"
    )
  );
});

test("ADMIN + EXECUTOR: task executor_consolidation toàn công ty", async () => {
  reset();
  await listTaskInbox(eventFor("ADMIN", "a@x.com", ["ADMIN", "EXECUTOR"]), {}, PAGE);
  const q = pageQuery();
  assert.deepEqual(q.params.slice(0, 2), [["executor_consolidation"], ["executor_consolidation"]]);
  assert.match(q.text, /FROM quotation_tasks t/);
});

test("role lạ: trả rỗng, không chạy SQL", async () => {
  reset();
  const out = await listTaskInbox(eventFor("NOBODY"), {}, PAGE);
  assert.deepEqual(out, { tasks: [], page: 2, pageSize: 20, total: 0 });
  assert.equal(state.queries.length, 0);
});

// ——— SQL chế độ task ———

test("SALES: chỉ báo giá mình own; draft + sales_draft, approved/rejected + sales_closing; chỉ task đang mở", async () => {
  reset();
  await listTaskInbox(eventFor("SALES", "Sales@Example.com"), {}, PAGE);
  const q = pageQuery();
  assert.deepEqual(q.params.slice(0, 3), [
    ["sales_draft", "sales_closing"],
    ["draft", "approved", "rejected"],
    "Sales@Example.com",
  ]);
  assert.match(q.text, /lower\(q\.sales_owner_username\) = lower\(\$3\)/);
  assert.match(q.text, /FROM quotation_tasks t/);
  assert.match(q.text, /t\.cycle_id = q\.current_cycle_id/);
  assert.match(q.text, /t\.task_status IN \('pending'::task_status_enum, 'in_progress'::task_status_enum\)/);
  assert.match(q.text, /WHEN 'sales_draft'::task_type_enum THEN q\.workflow_status = 'draft'::workflow_status_enum/);
  assert.match(
    q.text,
    /WHEN 'sales_closing'::task_type_enum\s+THEN q\.workflow_status IN \('approved'::workflow_status_enum, 'rejected'::workflow_status_enum\)/
  );
  assert.deepEqual(countQuery().params, q.params.slice(0, 3));
});

for (const [role, taskType] of [
  ["QA", "qa_rnd_review"],
  ["R&D", "qa_rnd_review"],
  ["EXECUTOR", "executor_consolidation"],
]) {
  test(`${role}: chỉ ${taskType}, toàn công ty (không lọc owner)`, async () => {
    reset();
    await listTaskInbox(eventFor(role), {}, PAGE);
    const q = pageQuery();
    assert.deepEqual(q.params.slice(0, 2), [[taskType], [taskType]]);
    assert.doesNotMatch(q.text, /sales_owner_username\) = lower/);
    assert.match(q.text, /t\.task_status IN \('pending'::task_status_enum, 'in_progress'::task_status_enum\)/);
  });
}

// ——— SQL chế độ báo giá ———

for (const role of ["ACCOUNTING", "DIRECTOR", "ADMIN"]) {
  test(`${role}: mỗi báo giá một dòng, mọi trạng thái trừ draft, kèm task mới nhất của vòng hiện tại`, async () => {
    reset();
    await listTaskInbox(eventFor(role), {}, PAGE);
    const q = pageQuery();
    assert.match(q.text, /FROM quotations q/);
    assert.match(q.text, /WHERE q\.workflow_status <> 'draft'::workflow_status_enum/);
    assert.match(q.text, /LEFT JOIN LATERAL \(/);
    assert.match(q.text, /WHERE t\.cycle_id = q\.current_cycle_id/);
    assert.match(q.text, /LIMIT 1\s+\) lt ON true/);
    // Task đã xong vẫn được kèm: không lọc task_status trong chế độ này.
    assert.doesNotMatch(q.text, /t\.task_status IN/);
    assert.doesNotMatch(q.text, /sales_owner_username\) = lower/);
    // Báo giá đã kết thúc → SLA normal.
    assert.deepEqual(q.params[0], ["closed", "cancelled"]);
    assert.match(q.text, /WHEN lt\.task_id IS NULL THEN 'normal'::text/);
    assert.match(q.text, /WHEN q\.workflow_status = ANY\(\$1::workflow_status_enum\[\]\) THEN 'normal'::text/);
  });
}

test("task «mới nhất» theo thứ tự bước: sales_closing > executor_consolidation > qa_rnd_review > sales_draft", async () => {
  reset();
  await listTaskInbox(eventFor("DIRECTOR"), {}, PAGE);
  const text = pageQuery().text;
  const rank = text.slice(text.indexOf("ORDER BY", text.indexOf("LATERAL")));
  assert.match(rank, /WHEN 'sales_closing'::task_type_enum THEN 3/);
  assert.match(rank, /WHEN 'executor_consolidation'::task_type_enum THEN 2/);
  assert.match(rank, /WHEN 'qa_rnd_review'::task_type_enum THEN 1/);
  assert.match(rank, /ELSE 0\s+END\s+DESC, t\.started_at DESC NULLS LAST/);
});

// ——— Thứ tự, lọc SLA, phân trang ———

test("thứ tự: overdue → warning → normal, rồi hạn tăng dần (NULL cuối), rồi mới tạo trước", async () => {
  for (const role of ["SALES", "QA", "ADMIN"]) {
    reset();
    await listTaskInbox(eventFor(role), {}, PAGE);
    assert.match(
      pageQuery().text,
      /ORDER BY\s+CASE effective_sla_state WHEN 'overdue' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,\s+sla_deadline_at ASC NULLS LAST,\s+created_at DESC,\s+q_code ASC/,
      role
    );
  }
});

test("lọc slaAlertState và phân trang LIMIT/OFFSET ở cuối tham số", async () => {
  for (const role of ["SALES", "EXECUTOR", "ACCOUNTING"]) {
    reset();
    await listTaskInbox(eventFor(role), { slaAlertState: "overdue" }, PAGE);
    const q = pageQuery();
    const n = q.params.length;
    assert.deepEqual(q.params.slice(n - 3), ["overdue", 20, 20], role);
    assert.match(q.text, new RegExp(`effective_sla_state = \\$${n - 2}`), role);
    assert.match(q.text, new RegExp(`LIMIT \\$${n - 1} OFFSET \\$${n}`), role);
    assert.equal(countQuery().params.length, n - 2, role);
  }
});

test("response: tasks theo đúng thứ tự SQL trả, total từ câu đếm, giữ page/pageSize", async () => {
  reset();
  state.countTotal = 41;
  state.rows = [
    baseRow({ q_code: "QUO-A", task_type: "sales_closing", workflow_status: "approved", effective_sla_state: "overdue" }),
    baseRow({ q_code: "QUO-B" }),
  ];
  const out = await listTaskInbox(eventFor("SALES"), {}, PAGE);
  assert.equal(out.total, 41);
  assert.equal(out.page, 2);
  assert.equal(out.pageSize, 20);
  assert.deepEqual(
    out.tasks.map((t) => t.quotation.code),
    ["QUO-A", "QUO-B"]
  );
});

// ——— Map dòng ———

test("dòng sales_draft: task không SLA, luôn normal", () => {
  const { quotation, task } = mapInboxRow(baseRow());
  assert.equal(quotation.workflowStatus, "draft");
  assert.equal(task.taskType, "sales_draft");
  assert.equal(task.taskStatus, "in_progress");
  assert.equal(task.slaDeadlineAt, null);
  assert.equal(task.slaDurationHours, null);
  assert.equal(task.slaAlertState, "normal");
});

test("chế độ báo giá: không có task → task null; báo giá đã hủy dùng effective_sla_state (normal)", () => {
  const noTask = mapInboxRow(baseRow({ workflow_status: "qa_rnd_review", task_id: null }));
  assert.equal(noTask.task, null);
  assert.equal(noTask.quotation.code, "QUO-261208-963-01");

  const cancelled = mapInboxRow(
    baseRow({
      workflow_status: "cancelled",
      task_type: "qa_rnd_review",
      task_status: "in_progress",
      sla_started_at: "2026-11-01T00:00:00.000Z",
      sla_deadline_at: "2026-11-02T00:00:00.000Z",
      effective_sla_state: "normal",
    })
  );
  assert.equal(cancelled.task.slaAlertState, "normal");
});

// ——— Vòng đời sales_draft ———

test("gửi lại mở task sales_draft cho vòng mới, không SLA", async () => {
  reset();
  const res = await prepareResubmit(eventFor("SALES", "sales@example.com"), {
    quotation_code: "QUO-261208-963-01",
    workflow_status: "rejected",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    customer_id: "c1",
    contact_id: "k1",
  }, { resubmitReason: "Khách đổi giấy" });
  assert.deepEqual(res, { ok: true, code: "QUO-261208-963-01" });
  const sql = state.txn[0][0].text;
  assert.match(sql, /ins_draft_task AS \(/);
  assert.match(sql, /SELECT quotation_code, cycle_id, 'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now\(\)\s+FROM upd/);
});

test("clone mở task sales_draft cho bản nháp mới, không SLA", async () => {
  reset();
  await cloneQuotation(
    eventFor("SALES", "sales@example.com"),
    { quotation_code: "QUO-261208-963-01", sales_owner_username: "sales@example.com", workflow_status: "draft", current_cycle_id: "c1", customer_id: "c1", contact_id: "k1" },
    {}
  );
  const task = state.txn[0].find((c) => /INSERT INTO quotation_tasks/.test(c.text));
  assert.match(task.text, /'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now\(\)/);
  assert.doesNotMatch(task.text, /sla_/);
});

test("sales_draft: path task hợp lệ, thuộc SALES, nhưng start/complete tay → 409", async () => {
  assert.equal(parseTaskTypeParam("sales_draft"), "sales_draft");
  assert.equal(TASK_ROLE.sales_draft, "SALES");
  const row = { quotation_code: "QUO-261208-963-01", workflow_status: "draft", current_cycle_id: "c1" };
  for (const fn of [startTask, completeTask]) {
    const res = await fn(eventFor("SALES"), row, "sales_draft");
    assert.equal(res.statusCode, 409);
    assert.match(JSON.parse(res.body).error.message, /submit/);
  }
});

test("báo cáo theo phòng không nhận sales_draft (thời gian soạn nháp không tính)", () => {
  assert.throws(() => parseReportFilters({ department: "sales_draft" }));
  assert.equal(parseReportFilters({ department: "sales_closing" }).department, "sales_closing");
});
