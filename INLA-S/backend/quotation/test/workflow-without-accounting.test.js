const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const state = { finalValue: 100, statements: [] };
const inlaDb = {
  async query(sql) {
    if (/FROM quotation_tasks/.test(sql)) {
      return { rows: [{ id: "t1", task_status: "in_progress", sla_started_at: null, sla_deadline_at: null }] };
    }
    if (/final_quotation_value FROM/.test(sql)) {
      state.finalValueSql = sql;
      return { rows: [{ final_quotation_value: state.finalValue }] };
    }
    if (/FROM quotation_line_items/.test(sql)) return { rows: [{ line_number: 1, unit_price: 10 }] };
    return { rows: [{ quotation_code: "QUO-261201-963-01", line_number: 1, unit_price: 10 }] };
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
const { parseExecutorConsolidation, parseTaskTypeParam, TASK_TYPES } = require("../src/services/validation");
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

test("consolidation goes straight to director review and accounting is not a task", () => {
  assert.deepEqual(WORKFLOW_BY_TASK_COMPLETE, { executor_consolidation: "director_review" });
  assert.deepEqual(taskTypesForStatus("accounting_review"), []);
  assert.equal(TASK_TYPES.includes("accounting_review"), false);
  assert.throws(() => parseTaskTypeParam("accounting_review"));
});

test("completing consolidation opens the director task with its SLA", async () => {
  state.finalValue = 100;
  await completeTask(eventFor("EXECUTOR"), row("executor_consolidation"), "executor_consolidation");
  const move = state.statements.find((s) => /WITH moved/.test(s.sql));
  assert.match(move.sql, /INSERT INTO quotation_tasks/);
  assert.match(move.sql, /'director_review'::task_type_enum/);
  assert.equal(move.params[3], "director_review");
  assert.equal(move.params[6], 2);
});

test("the last of QA and R&D opens the consolidation task", async () => {
  const locks = require("../src/services/qaRndLinePayload");
  assert.equal(typeof locks.validateQaCompleteForQuotation, "function");
  const src = require("node:fs").readFileSync(require.resolve("../src/services/tasks"), "utf8");
  assert.match(src, /nextTaskCte\("executor_consolidation", 3, 5\)/);
});

test("consolidation cannot complete without the final quotation value", async () => {
  state.finalValue = null;
  const res = await completeTask(eventFor("EXECUTOR"), row("executor_consolidation"), "executor_consolidation");
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /finalQuotationValue/);
  assert.match(state.finalValueSql, /quotation_executor_consolidation/);
});

test("EXECUTOR payload carries final value, VAT and payment terms; nothing is computed from quantity", () => {
  const parsed = parseExecutorConsolidation({ finalQuotationValue: 1250, vatRate: 8, paymentTerms: "Net 30" });
  assert.equal(Number(parsed.finalQuotationValue), 1250);
  assert.equal(Number(parsed.vatRate), 8);
  assert.equal(parsed.paymentTerms, "Net 30");
  const mapped = mapExecutorConsolidation({ final_quotation_value: "1250.00", vat_rate: "8.00", payment_terms: "Net 30" });
  assert.equal(mapped.finalQuotationValue, 1250);
  assert.equal(mapped.vatRate, 8);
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

test("ACCOUNTING has no workflow task in the inbox", () => {
  assert.deepEqual(inboxTaskTypes(eventFor("ACCOUNTING")), []);
});
