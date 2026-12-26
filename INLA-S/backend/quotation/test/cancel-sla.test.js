const test = require("node:test");
const assert = require("node:assert/strict");

/* Báo giá đã hủy: task quá hạn còn mở (dữ liệu cũ) phải hiện `normal`; RPT-03 không đếm task bị đóng do hủy. */
const state = { sql: [] };
require("./stub-external");
Object.assign(require("inla-s-db"), {
  async query(sql) {
    state.sql.push(sql);
    if (/FROM quotation_tasks WHERE cycle_id/.test(sql)) {
      return {
        rows: [
          {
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
const { loadTasks } = require("../src/services/aggregate");
const { getDepartmentsReport } = require("../src/services/reports");

test("loadTasks: báo giá cancelled → normal, còn lại vẫn overdue", async () => {
  assert.equal((await loadTasks("c1", { cancelled: true }))[0].slaAlertState, "normal");
  assert.equal((await loadTasks("c1"))[0].slaAlertState, "overdue");
});

test("RPT-03 loại task bị đóng do hủy báo giá", async () => {
  state.sql = [];
  const event = { __principal: { role: "ADMIN", username: "a@example.com", groups: ["ADMIN"] } };
  await getDepartmentsReport(event, { fromDate: "2026-12-01", toDate: "2026-12-31" });
  assert.match(state.sql[0], /t\.completed_at IS DISTINCT FROM q\.cancelled_at/);
});
