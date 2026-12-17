const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

/*
 * `quotation.clonedFromCode` (openapi QuotationDetailResponse, 2026-12-17): mã báo giá nguồn lấy từ
 * `quotation_source_snapshot.source_code`; UI hiện mã này, không hiện UUID. DB giả ghi lại SQL + tham số.
 */

const SNAP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const state = { queries: [], sourceRows: [{ source_code: "QUO-261201-123-01" }] };

const inlaDb = {
  async query(text, params) {
    state.queries.push({ text, params });
    if (/FROM quotation_source_snapshot WHERE id/.test(text)) return { rows: state.sourceRows };
    return { rows: [] };
  },
  isDatabaseConfigured: () => true,
};

require("./stub-external");
Object.assign(require("inla-s-db"), inlaDb);
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (id === "./previousCycle") {
    return {
      isCarriedFromPreviousCycle: () => false,
      loadCycleRow: async () => null,
      loadPreviousCycleResult: async () => null,
    };
  }
  return original.apply(this, arguments);
};
const { mapQuotation } = require("../src/services/mappers");
const { SELECT_QUOTATION } = require("../src/services/access");
const { loadQuotationLanding } = require("../src/services/quotationLanding");
Module.prototype.require = original;

function reset(rows = [{ source_code: "QUO-261201-123-01" }]) {
  state.queries = [];
  state.sourceRows = rows;
}

test("mapQuotation: cloned_from_code → clonedFromCode (mã, không phải UUID); vắng → bỏ qua", () => {
  const base = { quotation_code: "QUO-261217-999-01", workflow_status: "draft", business_outcome: "not_updated" };
  const cloned = mapQuotation({ ...base, cloned_from_snapshot_id: SNAP, cloned_from_code: "QUO-261201-123-01" });
  assert.equal(cloned.clonedFromCode, "QUO-261201-123-01");
  assert.equal(cloned.clonedFromSnapshotId, SNAP);
  assert.equal(mapQuotation(base).clonedFromCode, undefined);
  assert.equal(mapQuotation({ ...base, cloned_from_code: null }).clonedFromCode, undefined);
});

test("SELECT_QUOTATION lấy cloned_from_code từ quotation_source_snapshot theo cloned_from_snapshot_id của báo giá", () => {
  assert.match(
    SELECT_QUOTATION,
    /\(SELECT sc\.source_code FROM quotation_source_snapshot sc WHERE sc\.id = q\.cloned_from_snapshot_id\) AS cloned_from_code/
  );
});

test("landing: báo giá clone → tra source_code của bản chụp nguồn theo cloned_from_snapshot_id", async () => {
  reset();
  const out = await loadQuotationLanding({
    quotation_code: "QUO-261217-999-01",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    cloned_from_snapshot_id: SNAP,
  });
  assert.equal(out.quotation.clonedFromCode, "QUO-261201-123-01");
  const q = state.queries.find((x) => /FROM quotation_source_snapshot WHERE id/.test(x.text));
  assert.deepEqual(q.params, [SNAP]);
});

test("landing: hàng đã có cloned_from_code thì không tra lại", async () => {
  reset();
  const out = await loadQuotationLanding({
    quotation_code: "QUO-261217-999-01",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    cloned_from_snapshot_id: SNAP,
    cloned_from_code: "QUO-261201-123-02",
  });
  assert.equal(out.quotation.clonedFromCode, "QUO-261201-123-02");
  assert.ok(!state.queries.some((x) => /quotation_source_snapshot/.test(x.text)));
});

test("landing: báo giá không phải bản sao → không tra bản chụp nguồn, không có clonedFromCode", async () => {
  reset();
  const out = await loadQuotationLanding({
    quotation_code: "QUO-261217-999-02",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    cloned_from_snapshot_id: null,
  });
  assert.equal(out.quotation.clonedFromCode, undefined);
  assert.ok(!state.queries.some((x) => /quotation_source_snapshot/.test(x.text)));
});

test("landing: bản chụp nguồn không còn → clonedFromCode vắng, không lỗi", async () => {
  reset([]);
  const out = await loadQuotationLanding({
    quotation_code: "QUO-261217-999-01",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "c1",
    cloned_from_snapshot_id: SNAP,
  });
  assert.equal(out.quotation.clonedFromCode, undefined);
});
