const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/* GET landing trả `resubmitReason` chỉ cho chu kỳ `re_submit`, để form sửa nháp điền sẵn. */

let cycleRow = null;

require("./stub-external");
Object.assign(require("inla-s-db"), { query: async () => ({ rows: [] }), isDatabaseConfigured: () => true });
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "./previousCycle") {
    return {
      isCarriedFromPreviousCycle: () => false,
      loadCycleRow: async () => cycleRow,
      loadPreviousCycleResult: async () => null,
    };
  }
  return original.apply(this, arguments);
};
const { loadQuotationLanding } = require("../src/services/quotationLanding");
Module.prototype.require = original;

const header = {
  quotation_code: "QUO-261225-999-001",
  workflow_status: "draft",
  business_outcome: "not_updated",
  current_cycle_id: "c1",
};

test("landing: nháp re_submit trả lý do đang lưu, null khi đã xóa", async () => {
  cycleRow = { cycle_type: "re_submit", resubmit_reason: "Khách đổi số lượng" };
  assert.equal((await loadQuotationLanding(header)).resubmitReason, "Khách đổi số lượng");
  cycleRow = { cycle_type: "re_submit", resubmit_reason: null };
  assert.equal((await loadQuotationLanding(header)).resubmitReason, null);
});

test("landing: chu kỳ new không có field resubmitReason", async () => {
  cycleRow = { cycle_type: "new", resubmit_reason: null };
  assert.equal("resubmitReason" in (await loadQuotationLanding(header)), false);
});
