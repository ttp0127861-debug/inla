const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

// One shared QA + R&D task `qa_rnd_review` (migration 051).
const state = {
  taskStatus: "in_progress",
  statements: [],
  qaErr: null,
  rndErr: null,
  calls: [],
  linesWithoutRnd: [],
  emptyRun: false,
};
const inlaDb = {
  async query(sql) {
    if (/NOT EXISTS[\s\S]*'rnd'::attachment_section_enum/.test(sql)) {
      return { rows: state.linesWithoutRnd.map((line_number) => ({ line_number })) };
    }
    if (/FROM quotation_tasks/.test(sql)) {
      return { rows: [{ id: "t1", task_status: state.taskStatus, sla_started_at: null, sla_deadline_at: null }] };
    }
    return { rows: [] };
  },
  async runWithRequestContext(_event, build) {
    const stmts = build({ query: (sql, params) => ({ sql, params }) });
    state.statements = stmts;
    return stmts.map(() => ({ rows: state.emptyRun ? [] : [{ id: "t1" }] }));
  },
  isDatabaseConfigured: () => true,
};
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "inla-s-db") return inlaDb;
  if (id === "@aws-sdk/client-cognito-identity-provider") {
    return { CognitoIdentityProviderClient: class {}, GetUserCommand: class {} };
  }
  if (id === "./qaRndLinePayload") {
    return {
      validateQaCompleteForQuotation: async () => (state.calls.push("qa"), state.qaErr),
      validateRndCompleteForQuotation: async () => (state.calls.push("rnd"), state.rndErr),
      fetchLineNumbersOrdered: async () => [1, 2],
      fetchQaLinesForQuotation: async () => [{ lineNumber: 1, runQaNote: "qa 1" }, { lineNumber: 2, runQaNote: "qa 2" }],
      fetchRndLinesForQuotation: async () => [{ lineNumber: 2, dieCost: 5 }],
    };
  }
  if (id === "./aggregate") return { buildQuotationDetail: async () => ({ ok: true }) };
  if (id === "./access") {
    return {
      fetchQuotationRow: async () => ({
        quotation_code: "QUO-261201-963-001",
        workflow_status: "executor_consolidation",
        business_outcome: "not_updated",
        sales_owner_username: "s@example.com",
      }),
      NON_DRAFT_READER_ROLES: [],
    };
  }
  return original.apply(this, arguments);
};

const { SUBMIT_TASK_TYPES, TASK_TYPES: SLA_TASK_TYPES } = require("../src/services/sla");
const { completeTask, startTask } = require("../src/services/tasks");
const { cancelQuotation } = require("../src/services/quotations");
const { assertRolePayloadEditable } = require("../src/services/rolePayloadGate");
const { inboxTaskTypes } = require("../src/services/taskInbox");
const { TASK_ROLE } = require("../src/middleware/auth");
const { taskTypesForStatus } = require("../src/services/workflow");
const { parseTaskTypeParam } = require("../src/services/validation");
Module.prototype.require = original;

function eventFor(role) {
  return { __principal: { role, username: `${role}@example.com`, groups: [role] } };
}
const row = (status) => ({
  quotation_code: "QUO-261201-963-001",
  workflow_status: status,
  current_cycle_id: "c1",
  cycle_type: "new",
});

test("submit creates one shared task (SLA hours come from sla_configurations, 057)", () => {
  assert.deepEqual(SUBMIT_TASK_TYPES, ["qa_rnd_review"]);
  assert.deepEqual(taskTypesForStatus("qa_rnd_review"), ["qa_rnd_review"]);
  for (const old of ["qa_review", "rnd_review"]) {
    assert.equal(SLA_TASK_TYPES.includes(old), false);
    assert.throws(() => parseTaskTypeParam(old));
  }
});

test("QA and R&D both see the shared task; only R&D may start or complete it", () => {
  assert.deepEqual(inboxTaskTypes(eventFor("QA")), ["qa_rnd_review"]);
  assert.deepEqual(inboxTaskTypes(eventFor("R&D")), ["qa_rnd_review"]);
  assert.equal(TASK_ROLE.qa_rnd_review, "R&D");
  assert.equal(TASK_ROLE.qa_review, undefined);
  assert.equal(TASK_ROLE.rnd_review, undefined);
});

test("QA and R&D data are editable in qa_rnd_review whatever the task status", async () => {
  for (const status of ["pending", "in_progress", "completed"]) {
    state.taskStatus = status;
    assert.equal(await assertRolePayloadEditable(row("qa_rnd_review"), "qa_rnd_review"), null, status);
  }
  for (const status of ["draft", "executor_consolidation", "approved"]) {
    assert.equal((await assertRolePayloadEditable(row(status), "qa_rnd_review"))?.statusCode, 409, status);
  }
});

test("later stages still need their task open to save", async () => {
  state.taskStatus = "completed";
  assert.equal(
    (await assertRolePayloadEditable(row("executor_consolidation"), "executor_consolidation"))?.statusCode,
    409
  );
});

test("completing the shared task checks QA and R&D data and moves to consolidation", async () => {
  state.taskStatus = "in_progress";
  state.calls = [];
  const res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
  // Response chỉ gồm header báo giá + QA / R&D từng SKU (không Sales, không EXECUTOR).
  assert.deepEqual(Object.keys(res).sort(), ["lineItems", "quotation"]);
  assert.equal(res.quotation.workflowStatus, "executor_consolidation");
  assert.deepEqual(res.lineItems, [
    { lineNumber: 1, qaData: { lineNumber: 1, runQaNote: "qa 1" }, rndData: null },
    { lineNumber: 2, qaData: { lineNumber: 2, runQaNote: "qa 2" }, rndData: { lineNumber: 2, dieCost: 5 } },
  ]);
  assert.deepEqual(state.calls, ["qa", "rnd"]);
  const move = state.statements.find((s) => /WITH moved/.test(s.sql));
  assert.match(move.sql, /workflow_status = 'executor_consolidation'::workflow_status_enum/);
  assert.doesNotMatch(move.sql, /NOT EXISTS/);
  assert.match(move.sql, /'executor_consolidation'::task_type_enum/);
  // QUO-07: version file R&D đang sống được ghi cho chu kỳ trong cùng transaction.
  const capture = state.statements.find((s) => /INSERT INTO quotation_cycle_attachments/.test(s.sql));
  assert.ok(capture, "có INSERT quotation_cycle_attachments");
  assert.deepEqual(capture.params, ["QUO-261201-963-001", "c1", "R&D@example.com", null]);
  assert.match(capture.sql, /section = 'rnd'::attachment_section_enum AND a\.deleted_at IS NULL/);
  assert.match(capture.sql, /max\(version\)[\s\S]*quotation_attachments_snapshot/);
});

test("mỗi SKU cần ít nhất 1 file R&D đang sống, kể cả khi ATTACHMENTS_ENABLED tắt", async () => {
  delete process.env.ATTACHMENTS_ENABLED;
  state.taskStatus = "in_progress";
  state.statements = [];
  state.linesWithoutRnd = [2, 3];
  const res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
  state.linesWithoutRnd = [];
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 2 — Cần ít nhất 1 tệp đính kèm R&D/);
  assert.match(res.body, /Dòng 3 — Cần ít nhất 1 tệp đính kèm R&D/);
  assert.deepEqual(state.statements, [], "không ghi gì");
});

test("missing QA data blocks completing the shared task", async () => {
  state.calls = [];
  state.qaErr = { statusCode: 400, body: "qa" };
  const res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
  state.qaErr = null;
  assert.equal(res.statusCode, 400);
});

// RND-D12 (chuyển từ IT it/tests/rnd/d-files-complete.spec.ts): thứ tự kiểm khi Hoàn thành task chung:
// QA mọi dòng → R&D mọi dòng → mỗi SKU ≥ 1 tệp R&D; lỗi ở bước trước chặn các bước sau.
test("RND-D12 thứ tự kiểm: QA sai + R&D sai + thiếu tệp → lỗi QA; QA đúng → lỗi R&D; R&D đúng → lỗi tệp; đủ cả ba → hoàn thành", async () => {
  state.taskStatus = "in_progress";
  state.statements = [];
  state.linesWithoutRnd = [1];
  state.qaErr = { statusCode: 400, body: "qa" };
  state.rndErr = { statusCode: 400, body: "rnd" };
  try {
    state.calls = [];
    let res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.body, "qa", "kiểm QA trước");
    assert.deepEqual(state.calls, ["qa"], "lỗi QA dừng, không kiểm R&D");

    state.qaErr = null;
    state.calls = [];
    res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.body, "rnd", "rồi R&D");
    assert.deepEqual(state.calls, ["qa", "rnd"]);

    state.rndErr = null;
    res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.message, "Dòng 1 — Cần ít nhất 1 tệp đính kèm R&D", "rồi tệp");
    assert.deepEqual(state.statements, [], "không ghi gì");

    state.linesWithoutRnd = [];
    res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.quotation.workflowStatus, "executor_consolidation");
  } finally {
    state.qaErr = null;
    state.rndErr = null;
    state.linesWithoutRnd = [];
  }
});

// RND-D7 / RND-D8 (chuyển từ IT): message thiếu tệp R&D đúng từng chữ; nhiều SKU thiếu → gộp, mỗi dòng một câu.
test("RND-D7/D8 thiếu tệp R&D: một SKU → một câu; nhiều SKU → gộp theo dòng, đúng từng chữ", async () => {
  state.taskStatus = "in_progress";
  state.statements = [];
  const missing = (n) => `Dòng ${n} — Cần ít nhất 1 tệp đính kèm R&D`;
  try {
    state.linesWithoutRnd = [2];
    let res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.message, missing(2));
    state.linesWithoutRnd = [2, 3];
    res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(JSON.parse(res.body).error.message, [missing(2), missing(3)].join("\n"));
    assert.deepEqual(state.statements, [], "không ghi gì, trạng thái giữ nguyên");
  } finally {
    state.linesWithoutRnd = [];
  }
});

// Bấm lặp / race: sự kiện lịch sử phải gắn vào kết quả UPDATE (0 dòng → không ghi sự kiện).
test("task_complete: sự kiện chỉ ghi từ CTE `done` của UPDATE task, không INSERT độc lập", async () => {
  state.taskStatus = "in_progress";
  await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
  const upd = state.statements.find((s) => /UPDATE quotation_tasks/.test(s.sql));
  assert.match(upd.sql, /WITH done AS \(\s*UPDATE quotation_tasks/);
  assert.match(upd.sql, /'task_complete'::workflow_action_type_enum[\s\S]*FROM done/);
  assert.match(upd.sql, /SELECT id FROM done/);
  const loose = state.statements.filter(
    (s) => /^\s*INSERT INTO quotation_workflow_events/.test(s.sql)
  );
  assert.equal(loose.length, 0);
});

test("task_complete lặp (UPDATE trả 0 dòng): 409, không coi là thành công", async () => {
  state.taskStatus = "in_progress";
  state.emptyRun = true;
  try {
    const res = await completeTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
    assert.equal(res.statusCode, 409);
  } finally {
    state.emptyRun = false;
  }
});

test("task_start: sự kiện chỉ lấy từ CTE `started`, UPDATE có điều kiện, không INSERT độc lập", async () => {
  state.taskStatus = "pending";
  state.statements = [];
  await startTask(eventFor("R&D"), row("qa_rnd_review"), "qa_rnd_review");
  assert.equal(state.statements.length, 1);
  const { sql } = state.statements[0];
  assert.match(sql, /WITH started AS \(\s*UPDATE quotation_tasks/);
  assert.match(sql, /task_status = 'pending' OR started_at IS NULL/);
  assert.match(sql, /'task_start'::workflow_action_type_enum[\s\S]*FROM started/);
  assert.doesNotMatch(sql, /^\s*INSERT INTO quotation_workflow_events/);
});

test("cancel: sự kiện chỉ lấy từ CTE `upd`, UPDATE chỉ khi chưa cancelled", async () => {
  state.statements = [];
  await cancelQuotation(eventFor("ADMIN"), row("qa_rnd_review"));
  assert.equal(state.statements.length, 3);
  const [{ sql }, closeTasks, endCycle] = state.statements;
  // Đóng task mở + kết thúc chu kỳ, chỉ khi câu đầu vừa hủy báo giá (cùng transaction).
  assert.match(closeTasks.sql, /UPDATE quotation_tasks t SET[\s\S]*completed_at = now\(\),\s*sla_completed_at = now\(\),\s*sla_alert_state =/);
  assert.match(closeTasks.sql, /t\.task_status <> 'completed'::task_status_enum/);
  assert.match(endCycle.sql, /UPDATE workflow_cycles wc SET ended_at = now\(\)[\s\S]*wc\.ended_at IS NULL/);
  for (const stmt of [closeTasks, endCycle]) {
    assert.match(stmt.sql, /q\.cancelled_at = now\(\)/);
    assert.deepEqual(stmt.params, ["QUO-261201-963-001"]);
  }
  assert.match(sql, /WITH upd AS \(\s*UPDATE quotations/);
  assert.match(sql, /workflow_status <> 'cancelled'::workflow_status_enum/);
  assert.match(sql, /'cancel'::workflow_action_type_enum[\s\S]*FROM upd/);
  assert.doesNotMatch(sql, /^\s*INSERT INTO quotation_workflow_events/);
});
