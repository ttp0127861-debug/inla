const test = require("node:test");
const assert = require("node:assert/strict");

/* «Lịch sử SLA»: task của mọi vòng, kèm `cycleNumber`, ở cả chi tiết và landing. */
require("./stub-external");
const past = { sla_started_at: "2020-01-01T00:00:00Z", sla_deadline_at: "2020-01-02T00:00:00Z" };
const rows = [
  { ...past, id: "t1", cycle_id: "c1", cycle_number: 1, task_type: "qa_rnd_review", sla_completed_at: "2020-01-03T00:00:00Z" },
  { ...past, id: "t2", cycle_id: "c2", cycle_number: 2, task_type: "qa_rnd_review", sla_completed_at: null },
];
const calls = [];
Object.assign(require("inla-s-db"), {
  async query(sql, params) {
    if (/JOIN workflow_cycles wc ON wc\.id = t\.cycle_id/.test(sql)) {
      calls.push({ sql, params });
      return { rows };
    }
    return { rows: [] };
  },
});
const { loadTaskHistory, buildQuotationDetail } = require("../src/services/aggregate");
const { loadQuotationLanding } = require("../src/services/quotationLanding");

const quotationRow = { quotation_code: "QUO-261231-001-001", current_cycle_id: "c2", workflow_status: "qa_rnd_review" };

test("loadTaskHistory: mọi vòng của báo giá, đúng số vòng; cancelled → normal", async () => {
  calls.length = 0;
  const tasks = await loadTaskHistory(quotationRow.quotation_code);
  assert.deepEqual(tasks.map((t) => [t.cycleNumber, t.slaAlertState]), [[1, "normal"], [2, "overdue"]]);
  assert.match(calls[0].sql, /WHERE t\.quotation_code = \$1/);
  assert.deepEqual(calls[0].params, [quotationRow.quotation_code]);
  const cancelled = await loadTaskHistory(quotationRow.quotation_code, { cancelled: true });
  assert.deepEqual(cancelled.map((t) => t.slaAlertState), ["normal", "normal"]);
});

test("chi tiết và landing trả taskHistory", async () => {
  for (const load of [buildQuotationDetail, loadQuotationLanding]) {
    const { taskHistory } = await load(quotationRow);
    assert.deepEqual(taskHistory.map((t) => t.cycleNumber), [1, 2]);
  }
});
