const test = require("node:test");
const assert = require("node:assert/strict");

/* GET landing trả task của vòng hiện tại kèm SLA, để đầu trang và «Lịch sử SLA» không ghi sai «Trong hạn». */

require("./stub-external");
Object.assign(require("inla-s-db"), {
  isDatabaseConfigured: () => true,
  async query(sql) {
    if (/FROM workflow_cycles/.test(sql)) return { rows: [{ id: "c1", cycle_number: 1, cycle_type: "new" }] };
    if (/FROM quotation_tasks WHERE cycle_id/.test(sql)) {
      return {
        rows: [
          {
            cycle_id: "c1",
            task_type: "qa_rnd_review",
            task_status: "in_progress",
            sla_started_at: "2020-01-01T00:00:00Z",
            sla_deadline_at: "2020-01-02T00:00:00Z",
            sla_completed_at: null,
          },
        ],
      };
    }
    return { rows: [] };
  },
});
const { loadQuotationLanding } = require("../src/services/quotationLanding");

const header = {
  quotation_code: "QUO-261225-999-001",
  workflow_status: "qa_rnd_review",
  business_outcome: "not_updated",
  current_cycle_id: "c1",
};

test("landing: trả currentCycle và task quá hạn", async () => {
  const out = await loadQuotationLanding(header);
  assert.equal(out.currentCycle.cycleNumber, 1);
  assert.equal(out.tasks[0].slaAlertState, "overdue");
  assert.equal(out.tasks[0].slaDeadlineAt, "2020-01-02T00:00:00Z");
});

test("landing: báo giá cancelled → task normal; chưa có vòng → tasks rỗng", async () => {
  const cancelled = await loadQuotationLanding({ ...header, workflow_status: "cancelled" });
  assert.equal(cancelled.tasks[0].slaAlertState, "normal");
  assert.deepEqual((await loadQuotationLanding({ ...header, current_cycle_id: null })).tasks, []);
});
