const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const state = { header: null, lines: [], statements: [], queries: [] };
const inlaDb = {
  async query(sql) {
    state.queries.push(sql);
    if (/FROM quotation_tasks/.test(sql)) {
      return { rows: [{ id: "t1", task_status: "in_progress", sla_started_at: null, sla_deadline_at: null }] };
    }
    if (/FROM quotation_executor_consolidation/.test(sql)) return { rows: state.header ? [state.header] : [] };
    if (/FROM quotation_line_items li/.test(sql)) return { rows: state.lines };
    return { rows: [{ quotation_code: "QUO-261201-963-001", line_number: 1 }] };
  },
  async runWithRequestContext(_event, build) {
    const stmts = build({ query: (sql, params) => ({ sql, params }) });
    state.statements = stmts;
    return stmts.map(() => ({ rows: [{ id: "t1" }] }));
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

const { WORKFLOW_BY_TASK_COMPLETE, taskTypesForStatus } = require("../src/services/workflow");
const { completeTask } = require("../src/services/tasks");
const { canReadQuotation, appendReadScopeWhere } = require("../src/services/access");
const { parseTaskTypeParam, TASK_TYPES } = require("../src/services/validation");
const { inboxTaskTypes } = require("../src/services/taskInbox");
const { mapExecutorConsolidation } = require("../src/services/mappers");

function eventFor(role, username = "owner@example.com") {
  return { __principal: { role, username, groups: [role] } };
}
const row = (status) => ({
  quotation_code: "QUO-261201-963-01",
  workflow_status: status,
  current_cycle_id: "c1",
  cycle_type: "new",
  sales_owner_username: "owner@example.com",
});

function execLine(n, extra = {}) {
  return {
    line_number: n,
    unit_price: null,
    line_remark: null,
    executor_rejected: false,
    executor_rejection_reason: null,
    printing_plate_cost: "0",
    die_cost: "0",
    ...extra,
  };
}

function resetExecutor(lines, header = { vat_rate: "10.00" }) {
  state.lines = lines;
  state.header = header;
  state.statements = [];
  state.queries = [];
}

async function completeExecutor() {
  return completeTask(eventFor("EXECUTOR"), row("executor_consolidation"), "executor_consolidation");
}

function moveStatement() {
  return state.statements.find((s) => /WITH moved/.test(s.sql));
}

test("accounting / director are not tasks; no generic next stage after consolidation (055)", () => {
  assert.deepEqual(WORKFLOW_BY_TASK_COMPLETE, {});
  assert.deepEqual(TASK_TYPES, ["qa_rnd_review", "executor_consolidation", "sales_closing"]);
  for (const removed of ["accounting_review", "director_review"]) {
    assert.deepEqual(taskTypesForStatus(removed), []);
    assert.throws(() => parseTaskTypeParam(removed));
  }
});

test("executor Hoàn thành: ≥ 1 SKU có giá → approved, outcome not_updated, mở task sales_closing 24 giờ (không director)", async () => {
  resetExecutor([
    execLine(1, { unit_price: "1200.00" }),
    execLine(2, { executor_rejected: true, executor_rejection_reason: "Không làm được" }),
  ]);
  const res = await completeExecutor();
  assert.equal(res.statusCode, undefined);
  const move = moveStatement();
  assert.match(move.sql, /INSERT INTO quotation_tasks/);
  assert.match(move.sql, /'sales_closing'::task_type_enum, 'in_progress'::task_status_enum/);
  assert.doesNotMatch(move.sql, /director_review/);
  assert.equal(move.params[7], 24);
  assert.match(move.sql, /business_outcome = CASE WHEN \$3::text = 'approved' THEN 'not_updated'/);
  assert.equal(move.params[2], "approved");
  assert.equal(move.params[4], "approve");
  assert.equal(move.params[5], "EXECUTOR");
  assert.equal(move.params[6], null);
  const taskDone = state.statements.find((s) => /UPDATE quotation_tasks/.test(s.sql));
  assert.match(taskDone.sql, /'completed'::task_status_enum/);
});

test("executor Hoàn thành: mọi SKU bị từ chối → rejected, ghi chú = lý do SKU đầu", async () => {
  resetExecutor([
    execLine(1, { executor_rejected: true, executor_rejection_reason: "Giá giấy tăng" }),
    execLine(2, { executor_rejected: true, executor_rejection_reason: "Không đủ máy" }),
  ]);
  await completeExecutor();
  const move = moveStatement();
  assert.equal(move.params[2], "rejected");
  assert.equal(move.params[4], "reject");
  assert.equal(move.params[6], "Giá giấy tăng");
  assert.equal(move.params[7], 2, "SLA Sales chốt báo giá rejected 2 giờ");
});

test("EXEC-D1 executor Hoàn thành kiểm chặt: thiếu giá, giá ≤ 0, từ chối thiếu lý do, từ chối còn giá, VAT ngoài 0–100", async () => {
  resetExecutor(
    [
      execLine(1),
      execLine(2, { unit_price: "0" }),
      execLine(3, { unit_price: "-1" }),
      execLine(4, { executor_rejected: true, executor_rejection_reason: "  " }),
      execLine(5, { executor_rejected: true, executor_rejection_reason: "x", unit_price: "10" }),
      execLine(6, { unit_price: "10", executor_rejection_reason: "thừa" }),
      execLine(7, { unit_price: "10" }),
    ],
    { vat_rate: "101" }
  );
  const res = await completeExecutor();
  assert.equal(res.statusCode, 400);
  const lines = JSON.parse(res.body).error.message.split("\n");
  assert.deepEqual(lines, [
    "Thuế VAT phải từ 0 đến 100",
    "Dòng 1 — Nhập đơn giá",
    "Dòng 2 — Đơn giá phải lớn hơn 0",
    "Dòng 3 — Đơn giá phải lớn hơn 0",
    "Dòng 4 — Nhập lý do từ chối",
    "Dòng 5 — SKU đã từ chối không được có đơn giá",
    "Dòng 6 — SKU chưa từ chối không được có lý do từ chối",
  ]);
  assert.equal(state.statements.length, 0);
});

test("executor Hoàn thành không kiểm file và không đọc giá trị cuối", async () => {
  process.env.ATTACHMENTS_ENABLED = "true";
  resetExecutor([execLine(1, { unit_price: "5" })], { vat_rate: "0" });
  const res = await completeExecutor();
  delete process.env.ATTACHMENTS_ENABLED;
  assert.equal(res.statusCode, undefined);
  assert.equal(state.queries.some((q) => /quotation_attachments/.test(q)), false);
  assert.equal(state.queries.some((q) => /final_quotation_value/.test(q)), false);
});

test("R&D hoàn thành mở task executor ở in_progress, SLA và giờ bắt đầu cùng lúc vào bước", async () => {
  const src = require("node:fs").readFileSync(require.resolve("../src/services/tasks"), "utf8");
  assert.match(src, /nextTaskCte\("executor_consolidation", 3, 5\)/);
  assert.match(src, /IN_PROGRESS_ON_ENTRY = new Set\(\["executor_consolidation"\]\)/);
  assert.match(src, /salesClosingTaskCte\(4, 8\)/);
});

test("phần chung EXECUTOR: VAT, điều khoản, điều kiện giao, ghi chú; không còn giá trị cuối", () => {
  const mapped = mapExecutorConsolidation({
    final_quotation_value: "1250.00",
    vat_rate: "8.00",
    payment_terms: "Net 30",
    delivery_terms: "Kho KH",
    consolidation_note: "n",
  });
  assert.deepEqual(mapped, { deliveryTerms: "Kho KH", consolidationNote: "n", paymentTerms: "Net 30", vatRate: 8 });
});

test("a draft is readable by its SALES owner only", () => {
  for (const role of ["ADMIN", "QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR"]) {
    assert.equal(canReadQuotation(eventFor(role), row("draft")), false, role);
    assert.equal(canReadQuotation(eventFor(role), row("approved")), true, role);
    const where = [];
    appendReadScopeWhere(eventFor(role), where, []);
    assert.deepEqual(where, ["q.workflow_status <> 'draft'::workflow_status_enum"], role);
  }
  assert.equal(canReadQuotation(eventFor("SALES"), row("draft")), true);
  assert.equal(canReadQuotation(eventFor("SALES", "other@example.com"), row("draft")), false);
});

test("ACCOUNTING and DIRECTOR (read-only) own no workflow task type (inbox lists quotations instead)", () => {
  assert.deepEqual(inboxTaskTypes(eventFor("ACCOUNTING")), []);
  assert.deepEqual(inboxTaskTypes(eventFor("DIRECTOR")), []);
});
