const test = require("node:test");
const assert = require("node:assert/strict");
const { computeSlaAlertState } = require("../src/services/sla");

const start = "2026-01-01T00:00:00Z";
const deadline = "2026-01-01T10:00:00Z";

test("quá hạn → overdue", () => {
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-01-01T13:00:00Z")), "overdue");
});

test("từ nửa SLA đến deadline → warning", () => {
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-01-01T05:00:00Z")), "warning");
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-01-01T09:00:00Z")), "warning");
});

test("nửa đầu SLA → normal", () => {
  assert.equal(computeSlaAlertState(start, deadline, null, new Date("2026-01-01T04:00:00Z")), "normal");
});

test("có completedAt → normal", () => {
  assert.equal(
    computeSlaAlertState(start, deadline, "2026-01-01T12:00:00Z", new Date("2026-01-01T13:00:00Z")),
    "normal"
  );
});

test("không có deadline → normal", () => {
  assert.equal(computeSlaAlertState(start, null, null, new Date("2026-01-01T13:00:00Z")), "normal");
});

test("regression: tham số thứ 3 là completedAt, không phải now", () => {
  // Gọi sai kiểu cũ (now ở vị trí completedAt) luôn ra normal; gọi đúng phải ra overdue.
  const now = new Date("2026-01-01T13:00:00Z");
  assert.equal(computeSlaAlertState(start, deadline, now), "normal");
  assert.equal(computeSlaAlertState(start, deadline, null, now), "overdue");
});
