const test = require("node:test");
const assert = require("node:assert/strict");

let queries;
let txnCalls;
let queryRows;
let insertRow;

const stub = {
  query: async (text, params) => {
    queries.push({ text, params });
    return { rows: queryRows };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    txnCalls.push(calls);
    return calls.map(() => ({ rows: [insertRow] }));
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);

const { parseSlaConfigurationInput, MAX_HOURS } = require("../src/services/slaConfig");
const handlers = require("../src/handlers/slaConfig");
const { mapError } = require("../src/lib/http");
const { computeSlaAlertState, WARNING_THRESHOLD_PERCENT } = require("../src/services/sla");

const NOW = new Date("2026-12-08T03:00:00.000Z");

function eventFor(role, extra = {}) {
  return { __principal: { role, username: `${role.toLowerCase()}@inla.vn`, groups: [role] }, ...extra };
}
function bodyOf(res) {
  return JSON.parse(res.body);
}
function reset() {
  queries = [];
  txnCalls = [];
  queryRows = [];
  insertRow = null;
}

const valid = { taskType: "qa_rnd_review", newHours: 6, resubmitHours: 2.5 };

test("parse: hợp lệ, effectiveFrom bỏ trống = ngay khi lưu", () => {
  assert.deepEqual(parseSlaConfigurationInput(valid, NOW), { ...valid, effectiveFrom: null });
  const at = "2026-12-20T08:00:00+07:00";
  assert.equal(parseSlaConfigurationInput({ ...valid, effectiveFrom: at }, NOW).effectiveFrom, "2026-12-20T01:00:00.000Z");
});

test("parse: taskType ngoài 2 công đoạn → lỗi (kể cả task đã bỏ)", () => {
  for (const taskType of [undefined, "", "qa_review", "director_review", "accounting_review", "executor_intake"]) {
    assert.throws(() => parseSlaConfigurationInput({ ...valid, taskType }, NOW), { name: "ValidationError" }, String(taskType));
  }
});

test("parse: giờ phải là số > 0, tối đa 2 chữ số thập phân, không quá MAX_HOURS (ADM-003)", () => {
  for (const bad of [undefined, null, "", "5", 0, -1, Number.NaN, Infinity, 1.234, MAX_HOURS + 1]) {
    assert.throws(() => parseSlaConfigurationInput({ ...valid, newHours: bad }, NOW), { name: "ValidationError" }, `newHours ${bad}`);
    assert.throws(() => parseSlaConfigurationInput({ ...valid, resubmitHours: bad }, NOW), { name: "ValidationError" }, `resubmitHours ${bad}`);
  }
  assert.equal(parseSlaConfigurationInput({ ...valid, newHours: 0.01 }, NOW).newHours, 0.01);
  assert.equal(parseSlaConfigurationInput({ ...valid, newHours: 1.1 }, NOW).newHours, 1.1);
  assert.equal(parseSlaConfigurationInput({ ...valid, newHours: MAX_HOURS }, NOW).newHours, MAX_HOURS);
});

test("parse: effectiveFrom phải có múi giờ, không ở quá khứ (quá 5 phút), tối đa 1 năm", () => {
  for (const bad of ["2026-12-20", "2026-12-20T08:00:00", "abc", 123, "2026-12-08T02:54:00Z", "2028-01-01T00:00:00Z"]) {
    assert.throws(() => parseSlaConfigurationInput({ ...valid, effectiveFrom: bad }, NOW), { name: "ValidationError" }, String(bad));
  }
  // Trễ 4 phút (lệch đồng hồ) vẫn nhận; DB lấy GREATEST(effectiveFrom, now()).
  assert.ok(parseSlaConfigurationInput({ ...valid, effectiveFrom: "2026-12-08T02:56:00Z" }, NOW).effectiveFrom);
});

test("chỉ ADMIN xem / sửa / xem lịch sử; role khác → 403, không chạm DB (ADM-001)", async () => {
  for (const role of ["SALES", "QA", "R&D", "EXECUTOR", "DIRECTOR", "ACCOUNTING"]) {
    reset();
    for (const call of [
      () => handlers.list(eventFor(role)),
      () => handlers.create(eventFor(role, { body: JSON.stringify(valid) })),
      () => handlers.history(eventFor(role)),
    ]) {
      const res = await call();
      assert.equal(res.statusCode, 403, role);
    }
    assert.equal(queries.length + txnCalls.length, 0, role);
  }
});

test("GET: mỗi công đoạn có phiên bản đang hiệu lực và các phiên bản đã lên lịch; ngưỡng 50%", async () => {
  reset();
  const v = (id, taskType, newHours, resubmitHours, effectiveFrom, scheduled, rank) => ({
    id: String(id),
    task_type: taskType,
    new_hours: String(newHours),
    resubmit_hours: String(resubmitHours),
    effective_from: effectiveFrom,
    created_by: "admin@inla.vn",
    created_at: "2026-12-01T00:00:00.000Z",
    is_scheduled: scheduled,
    rank_in_group: String(rank),
  });
  queryRows = [
    v(1, "qa_rnd_review", 5, 2, "2026-12-01T00:00:00.000Z", false, 2),
    v(3, "qa_rnd_review", 6, 3, "2026-12-05T00:00:00.000Z", false, 1),
    v(4, "qa_rnd_review", 7, 3.5, "2026-12-20T00:00:00.000Z", true, 1),
    v(2, "executor_consolidation", 2, 2, "2026-12-01T00:00:00.000Z", false, 1),
  ];
  const res = await handlers.list(eventFor("ADMIN"));
  assert.equal(res.statusCode, 200);
  const body = bodyOf(res);
  assert.equal(body.warningThresholdPercent, 50);
  assert.deepEqual(body.items.map((i) => i.taskType), ["qa_rnd_review", "executor_consolidation"]);
  assert.equal(body.items[0].current.id, 3);
  assert.equal(body.items[0].current.newHours, 6);
  assert.deepEqual(body.items[0].scheduled.map((s) => [s.id, s.newHours, s.resubmitHours]), [[4, 7, 3.5]]);
  assert.equal(body.items[1].current.resubmitHours, 2);
  assert.deepEqual(body.items[1].scheduled, []);
});

test("POST: ADMIN lưu phiên bản mới (INSERT-only, người tạo = ADMIN, hiệu lực không sớm hơn now()) → 201", async () => {
  reset();
  insertRow = {
    id: "9",
    task_type: "qa_rnd_review",
    new_hours: "6.00",
    resubmit_hours: "2.50",
    effective_from: "2026-12-08T03:00:00.000Z",
    created_by: "admin@inla.vn",
    created_at: "2026-12-08T03:00:00.000Z",
  };
  const res = await handlers.create(eventFor("ADMIN", { body: JSON.stringify(valid) }));
  assert.equal(res.statusCode, 201);
  assert.deepEqual(bodyOf(res).configuration, {
    id: 9,
    taskType: "qa_rnd_review",
    newHours: 6,
    resubmitHours: 2.5,
    effectiveFrom: "2026-12-08T03:00:00.000Z",
    createdBy: "admin@inla.vn",
    createdAt: "2026-12-08T03:00:00.000Z",
  });
  assert.equal(txnCalls.length, 1);
  const [insert] = txnCalls[0];
  assert.match(insert.text, /^INSERT INTO sla_configurations/);
  assert.match(insert.text, /GREATEST\(COALESCE\(\$4::timestamptz, now\(\)\), now\(\)\)/);
  assert.deepEqual(insert.params, ["qa_rnd_review", 6, 2.5, null, "admin@inla.vn"]);
});

test("POST: body sai → ValidationError (handler chung trả 400), không ghi DB", async () => {
  reset();
  await assert.rejects(
    handlers.create(eventFor("ADMIN", { body: JSON.stringify({ ...valid, newHours: 0 }) })),
    { name: "ValidationError" }
  );
  assert.equal(txnCalls.length, 0);
});

test("GET history: giá trị trước, trạng thái, lọc taskType; taskType sai → 400", async () => {
  reset();
  queryRows = [
    {
      id: "4", task_type: "qa_rnd_review", new_hours: "7", resubmit_hours: "3.5",
      effective_from: "2026-12-20T00:00:00.000Z", created_by: "admin@inla.vn", created_at: "2026-12-08T00:00:00.000Z",
      previous_id: "3", previous_new_hours: "6", previous_resubmit_hours: "3", state: "scheduled",
    },
    {
      id: "1", task_type: "qa_rnd_review", new_hours: "5", resubmit_hours: "2",
      effective_from: "2026-12-01T00:00:00.000Z", created_by: "system:migration-057", created_at: "2026-12-01T00:00:00.000Z",
      previous_id: null, previous_new_hours: null, previous_resubmit_hours: null, state: "superseded",
    },
  ];
  const res = await handlers.history(eventFor("ADMIN", { queryStringParameters: { taskType: "qa_rnd_review" } }));
  assert.equal(res.statusCode, 200);
  const { items } = bodyOf(res);
  assert.deepEqual(items[0].previous, { newHours: 6, resubmitHours: 3 });
  assert.equal(items[0].state, "scheduled");
  assert.equal(items[1].previous, null);
  assert.deepEqual(queries[0].params, ["qa_rnd_review", 200]);
  assert.match(queries[0].text, /WHERE task_type = \$1::task_type_enum/);

  const bad = await handlers.history(eventFor("ADMIN", { queryStringParameters: { taskType: "director_review" } }));
  assert.equal(bad.statusCode, 400);
});

test("thiếu cấu hình khi tạo task (DB SLA_CONFIGURATION_MISSING) → 409 với thông báo §9.4", () => {
  const res = mapError({ code: "P0001", message: "SLA_CONFIGURATION_MISSING: no SLA configuration for qa_rnd_review at …" });
  assert.equal(res.statusCode, 409);
  assert.deepEqual(bodyOf(res).error, {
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
