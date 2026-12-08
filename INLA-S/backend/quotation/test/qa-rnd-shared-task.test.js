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
const { completeTask } = require("../src/services/tasks");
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
  assert.deepEqual(capture.params, ["QUO-261201-963-001", "c1", "R&D@example.com"]);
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
