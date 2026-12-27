const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/*
 * Gửi lại báo giá (user decision 2026-12-09): prepare chỉ từ rejected + lý do bắt buộc, chụp kết quả vòng trước,
 * đóng sales_closing cũ; Sales chủ hủy nháp gửi lại; cờ SKU mang từ vòng trước.
 * DB giả: ghi lại SQL và tham số, không chạy SQL thật.
 */
const state = { queries: [], txn: [], txResult: null, closingTask: null, salesRelation: true };
const inlaDb = {
  async query(text, params) {
    state.queries.push({ text, params });
    if (/FROM customer_sales_relations/.test(text)) return { rows: state.salesRelation ? [{}] : [] };
    if (/FROM quotation_tasks/.test(text)) return { rows: state.closingTask ? [state.closingTask] : [] };
    if (/max\(cycle_number\)/.test(text)) return { rows: [{ n: 2 }] };
    // resolveLivingIdsForResubmit: snapshot nguồn, khách, liên hệ.
    return { rows: [{ customer_id: "c1", contact_id: "k1", id: "x", status: "active" }] };
  },
  async runWithRequestContext(_event, build) {
    const calls = [];
    build({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    state.txn.push(calls);
    return state.txResult(calls);
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), inlaDb);
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "./aggregate") return { buildQuotationDetail: async (row) => ({ ok: true, code: row?.code }) };
  if (id === "./access") {
    return {
      SELECT_QUOTATION: "",
      fetchQuotationRow: async (code) => ({ code }),
      appendReadScopeWhere() {},
      NON_DRAFT_READER_ROLES: new Set(["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"]),
      loadQuotationForRead: async () => ({}),
    };
  }
  return original.apply(this, arguments);
};
const { prepareResubmit, cancelResubmitDraft } = require("../src/services/quotations");
Module.prototype.require = original;
const { parseResubmitPrepare, parseResubmitSubmit, parseDraftSave } = require("../src/services/validation");
const { isCarriedFromPreviousCycle } = require("../src/services/previousCycle");

const CODE = "QUO-261209-123-004";
const SALES = { __principal: { role: "SALES", username: "test.sales@inla.vn", groups: ["SALES"] } };
const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";

function rejectedRow(extra = {}) {
  return {
    quotation_code: CODE,
    workflow_status: "rejected",
    business_outcome: "not_updated",
    current_cycle_id: "cyc-1",
    customer_id: "c1",
    contact_id: "k1",
    ...extra,
  };
}

function reset({ txRows = [{ cycle_id: "cyc-2" }], closingTask = null } = {}) {
  state.queries = [];
  state.txn = [];
  state.closingTask = closingTask;
  state.salesRelation = true;
  state.txResult = () => [{ rows: txRows }];
}

const errorOf = (res) => JSON.parse(res.body).error;

// ——— prepare ———

for (const status of ["approved", "closed", "draft", "qa_rnd_review", "cancelled"]) {
  test(`prepare từ ${status} → 409, không mở transaction`, async () => {
    reset();
    const res = await prepareResubmit(SALES, rejectedRow({ workflow_status: status, business_outcome: "lost" }), {
      resubmitReason: "x",
    });
    assert.equal(res.statusCode, 409);
    assert.equal(state.txn.length, 0);
  });
}

test("prepare từ rejected: chặn bằng trạng thái + chu kỳ, lưu lý do, chụp kết quả trước khi xóa, đóng sales_closing", async () => {
  reset();
  const res = await prepareResubmit(SALES, rejectedRow(), { resubmitReason: "Khách đổi giấy" });
  assert.deepEqual(res, { ok: true, code: CODE });
  const { text, params } = state.txn[0][0];
  // Chu kỳ mới chỉ tạo khi báo giá còn rejected và còn đúng chu kỳ cũ (bấm hai lần → 409).
  assert.match(text, /INSERT INTO workflow_cycles \(quotation_code, cycle_number, cycle_type, resubmit_reason\)/);
  assert.match(text, /q\.workflow_status = 'rejected'::workflow_status_enum\s+AND q\.current_cycle_id = \$4/);
  // Bản chụp đọc quotation_line_execution trong cùng câu với CTE xóa (cùng snapshot dữ liệu trước câu lệnh).
  assert.match(text, /snap_results AS \(\s+INSERT INTO quotation_cycle_line_results/);
  assert.match(text, /COALESCE\(ex\.executor_rejected, false\), ex\.executor_rejection_reason/);
  assert.match(text, /ins_line_reset AS \(/);
  assert.match(text, /UPDATE workflow_cycles wc SET ended_at = now\(\)\s+FROM upd WHERE wc\.id = \$4/);
  assert.match(text, /t\.task_type = 'sales_closing'::task_type_enum/);
  assert.match(text, /'task_complete'::workflow_action_type_enum/);
  assert.match(text, /'resubmit_open'::workflow_action_type_enum, \$3, \$6, \$9::text/);
  assert.equal(params[3], "cyc-1");
  assert.equal(params[4], "rejected");
  assert.equal(params[8], "Khách đổi giấy");
  assert.equal(params[9], "test.sales@inla.vn");
  assert.equal(params[10], "normal");
});

test("prepare: sales_closing đã quá hạn → ghi sla_alert_state overdue khi đóng", async () => {
  reset({
    closingTask: {
      sla_started_at: "2026-01-01T00:00:00.000Z",
      sla_deadline_at: "2026-01-01T02:00:00.000Z",
    },
  });
  await prepareResubmit(SALES, rejectedRow(), { resubmitReason: "x" });
  assert.equal(state.txn[0][0].params[10], "overdue");
});

test("prepare: câu SQL không đổi dòng nào (đã có người mở trước) → 409", async () => {
  reset({ txRows: [] });
  const res = await prepareResubmit(SALES, rejectedRow(), { resubmitReason: "x" });
  assert.equal(res.statusCode, 409);
  assert.match(errorOf(res).message, /no longer rejected/);
});

test("prepare: Sales chủ đã bị gỡ khỏi khách → 400 CUSTOMER_NOT_ASSIGNED, không mở transaction", async () => {
  reset();
  state.salesRelation = false;
  const res = await prepareResubmit(SALES, rejectedRow({ sales_owner_username: "owner-sub" }), { resubmitReason: "x" });
  assert.equal(res.statusCode, 400);
  assert.equal(errorOf(res).code, "CUSTOMER_NOT_ASSIGNED");
  // Không có transaction: báo giá vẫn rejected, không có chu kỳ mới.
  assert.equal(state.txn.length, 0);
  const relation = state.queries.find((q) => /FROM customer_sales_relations/.test(q.text));
  assert.deepEqual(relation.params, ["c1", "owner-sub"]);
});

// ——— parser ———

test("parseResubmitPrepare: lý do bắt buộc, cắt khoảng trắng, ≤ 2000", () => {
  assert.deepEqual(parseResubmitPrepare({ resubmitReason: "  Đổi giấy  " }), { resubmitReason: "Đổi giấy" });
  for (const bad of [{}, null, { resubmitReason: "" }, { resubmitReason: "   " }, { resubmitReason: "x".repeat(2001) }]) {
    assert.throws(() => parseResubmitPrepare(bad), (e) => e.name === "ValidationError");
  }
});

test("parseResubmitSubmit: lý do tùy chọn; gửi thì phải hợp lệ", () => {
  assert.deepEqual(parseResubmitSubmit({}), { resubmitReason: undefined });
  assert.deepEqual(parseResubmitSubmit({ resubmitReason: null }), { resubmitReason: undefined });
  assert.deepEqual(parseResubmitSubmit({ resubmitReason: " a " }), { resubmitReason: "a" });
  assert.throws(() => parseResubmitSubmit({ resubmitReason: "" }), (e) => e.name === "ValidationError");
});

test("parseDraftSave: resubmitReason chỉ kiểm kiểu / độ dài; rỗng → null; không gửi → không có key", () => {
  const base = { customerId: C, contactId: K, lineItems: [] };
  assert.equal("resubmitReason" in parseDraftSave(base), false);
  assert.equal(parseDraftSave({ ...base, resubmitReason: "" }).resubmitReason, null);
  assert.equal(parseDraftSave({ ...base, resubmitReason: null }).resubmitReason, null);
  assert.equal(parseDraftSave({ ...base, resubmitReason: "  lý do " }).resubmitReason, "lý do");
  assert.throws(() => parseDraftSave({ ...base, resubmitReason: 5 }), (e) => e.name === "ValidationError");
  assert.throws(() => parseDraftSave({ ...base, resubmitReason: "x".repeat(2001) }), (e) => e.name === "ValidationError");
});

// ——— Sales hủy nháp gửi lại ———

function resubmitDraft(extra = {}) {
  return {
    quotation_code: CODE,
    workflow_status: "draft",
    cycle_type: "re_submit",
    current_cycle_id: "cyc-2",
    customer_id: C,
    contact_id: K,
    ...extra,
  };
}

test("Sales hủy nháp NEW → 409 (dùng Xóa nháp), không mở transaction", async () => {
  reset();
  const res = await cancelResubmitDraft(SALES, resubmitDraft({ cycle_type: "new" }));
  assert.equal(res.statusCode, 409);
  assert.equal(state.txn.length, 0);
});

test("Sales hủy báo giá không phải nháp → 409", async () => {
  reset();
  const res = await cancelResubmitDraft(SALES, resubmitDraft({ workflow_status: "qa_rnd_review" }));
  assert.equal(res.statusCode, 409);
});

test("Sales hủy nháp gửi lại: chụp snapshot + cancelled trong một câu, đóng task nháp, kết thúc chu kỳ, ghi event", async () => {
  reset();
  state.txResult = () => [{ rows: [{ quotation_code: CODE }] }];
  const res = await cancelResubmitDraft(SALES, resubmitDraft());
  assert.deepEqual(res, { ok: true, code: CODE });
  const calls = state.txn[0];
  const snap = calls[0];
  assert.match(snap.text, /quotation_customer_snapshot/);
  // $5 chỉ ép một kiểu (enum): ép hai kiểu khác nhau → Postgres báo «inconsistent types deduced for parameter».
  assert.match(snap.text, /cancelled_at = CASE WHEN \$5::workflow_status_enum = 'cancelled'::workflow_status_enum THEN now\(\)/);
  assert.doesNotMatch(snap.text, /\$5::text/);
  assert.deepEqual(snap.params, [CODE, C, K, "test.sales@inla.vn", "cancelled", "test.sales@inla.vn"]);
  assert.match(calls[1].text, /task_type = 'sales_draft'::task_type_enum/);
  assert.match(calls[2].text, /UPDATE workflow_cycles SET ended_at = now\(\)/);
  assert.match(calls[3].text, /'draft'::workflow_status_enum, 'cancelled'::workflow_status_enum,\s+'cancel'::workflow_action_type_enum/);
  // Câu sau chỉ chạy khi câu đầu đã chuyển sang cancelled.
  for (const c of calls.slice(1)) assert.match(c.text, /workflow_status = 'cancelled'::workflow_status_enum/);
});

test("Sales hủy: câu chụp snapshot không đổi dòng nào → 409", async () => {
  reset();
  state.txResult = () => [{ rows: [] }];
  const res = await cancelResubmitDraft(SALES, resubmitDraft());
  assert.equal(res.statusCode, 409);
});

// ——— SKU mang từ vòng trước ———

test("isCarriedFromPreviousCycle: chỉ chu kỳ re_submit, dòng tạo trước chu kỳ", () => {
  const cycle = { cycle_type: "re_submit", created_at: "2026-12-09T03:00:00.000Z" };
  assert.equal(isCarriedFromPreviousCycle("2026-12-09T01:00:00.000Z", cycle), true);
  assert.equal(isCarriedFromPreviousCycle("2026-12-09T03:00:00.001Z", cycle), false);
  assert.equal(isCarriedFromPreviousCycle(new Date("2026-12-08T00:00:00Z"), cycle), true);
  assert.equal(isCarriedFromPreviousCycle("2026-12-09T01:00:00.000Z", { ...cycle, cycle_type: "new" }), false);
  assert.equal(isCarriedFromPreviousCycle(null, cycle), false);
  assert.equal(isCarriedFromPreviousCycle("2026-12-09T01:00:00.000Z", null), false);
});
