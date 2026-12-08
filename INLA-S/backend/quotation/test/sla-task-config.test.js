const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");

const { mapError } = require("../src/lib/http");
const { computeSlaAlertState, WARNING_THRESHOLD_PERCENT } = require("../src/services/sla");

/** API cấu hình SLA ở module `backend/configuration`; quotation chỉ đọc cấu hình khi tạo task. */

test("thiếu cấu hình khi tạo task (DB SLA_CONFIGURATION_MISSING) → 409 với thông báo §9.4", () => {
  const res = mapError({ code: "P0001", message: "SLA_CONFIGURATION_MISSING: no SLA configuration for qa_rnd_review at …" });
  assert.equal(res.statusCode, 409);
  assert.deepEqual(JSON.parse(res.body).error, {
    code: "SLA_CONFIGURATION_MISSING",
    message: "Không thể tạo công việc vì cấu hình SLA chưa đầy đủ. Vui lòng liên hệ Quản trị viên.",
  });
  // Lỗi rule khác của trigger vẫn 400 như cũ.
  assert.equal(mapError({ code: "P0001", message: "other rule" }).statusCode, 400);
});

test("ngưỡng cảnh báo cố định 50% (ADM-008)", () => {
  assert.equal(WARNING_THRESHOLD_PERCENT, 50);
  const start = "2026-12-08T00:00:00Z";
  const deadline = "2026-12-08T10:00:00Z";
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-12-08T04:59:00Z")), "normal");
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-12-08T05:00:00Z")), "warning");
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-12-08T10:00:01Z")), "overdue");
});

test("tạo task kế tiếp lấy SLA từ cấu hình (không còn số giờ ghi cứng)", () => {
  const src = require("node:fs").readFileSync(require.resolve("../src/services/tasks.js"), "utf8");
  assert.match(src, /slaSourceSql\(/);
  assert.doesNotMatch(src, /slaHoursForTask/);
  const sla = require("../src/services/sla");
  assert.equal(sla.slaHoursForTask, undefined);
  assert.equal(sla.NEW_HOURS, undefined);
});

test("quotation không còn route cấu hình SLA (đã chuyển sang backend/configuration)", async () => {
  const src = require("node:fs").readFileSync(require.resolve("../src/index.js"), "utf8");
  assert.doesNotMatch(src, /sla-configurations/);
});
