const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// Lưu QA/R&D/EXECUTOR chạy đua với Hoàn thành: bước đóng sau cổng đầu thì không ghi (409);
// dữ liệu đổi giữa lúc kiểm và lúc chuyển bước thì không Hoàn thành (409).

let stageOpen; // trạng thái lúc transaction ghi chạy
let executionRow;
let dataHash;
let onValidate; // lần lưu chen vào sau khi Hoàn thành đã đọc dữ liệu để kiểm
let txn;

db.query = async (text) => {
  if (/AS checked_hash/.test(text)) return { rows: [{ checked_hash: dataHash }] };
  if (/FROM quotation_tasks/.test(text)) return { rows: [{ id: "t1", task_status: "in_progress" }] };
  if (/FROM quotation_executor_consolidation/.test(text)) return { rows: [{ vat_rate: "10.00" }] };
  if (/SELECT line_number, layer_count/.test(text)) return { rows: [{ line_number: 1, layer_count: 3 }] };
  if (/FROM quotation_line_items li/.test(text)) {
    const rows = [{ ...executionRow }];
    onValidate?.();
    return { rows };
  }
  if (/FROM quotation_line_items WHERE/.test(text)) return { rows: [{ line_number: 1 }] };
  return { rows: [] };
};
db.runWithRequestContext = async (_e, fn) => {
  txn = fn({ query: (text, params) => ({ text, params }) });
  return txn.map((s) => {
    // Câu khóa (lưu) không trả dòng khi bước đã đóng.
    if (/FOR UPDATE OF q/.test(s.text)) return { rows: stageOpen ? [{}] : [] };
    // Câu `done` (Hoàn thành) chỉ trả dòng khi dấu vân tay còn khớp.
    if (/WITH done AS/.test(s.text)) return { rows: s.params.at(-1) === dataHash ? [{ id: "t1" }] : [] };
    return { rows: [] };
  });
};

const { updateExecutorConsolidation } = require("../src/services/payloads");
const { saveInOpenStage, openStageGuardSql } = require("../src/services/rolePayloadGate");
const { completeTask } = require("../src/services/tasks");

const row = {
  quotation_code: "QUO-261207-001-001",
  current_cycle_id: "c1",
  cycle_type: "new",
  workflow_status: "executor_consolidation",
};

test.beforeEach(() => {
  stageOpen = true;
  executionRow = { line_number: 1, unit_price: "1000.00", executor_rejected: false };
  dataHash = "before";
  onValidate = null;
  txn = null;
});

test("PUT executor sau khi bước đã đóng: khóa dòng trước, mọi UPDATE có điều kiện, trả 409", async () => {
  stageOpen = false;
  const res = await updateExecutorConsolidation({}, row, {
    deliveryTerms: "FOB",
    lineItems: [{ lineNumber: 1, unitPrice: null }],
  });
  assert.equal(res.statusCode, 409);
  const [lock, ...updates] = txn;
  assert.match(lock.text, /FROM quotations q[\s\S]*FOR UPDATE OF q/);
  assert.equal(updates.length, 2);
  for (const { text } of updates) {
    assert.match(text, /workflow_status = 'executor_consolidation'/);
    assert.match(text, /task_status != 'completed'/);
  }
});

test("QA/R&D: điều kiện theo trạng thái, không phụ thuộc trạng thái task chung", async () => {
  stageOpen = false;
  const res = await saveInOpenStage({}, row.quotation_code, "qa_rnd_review", () => []);
  assert.equal(res.statusCode, 409);
  assert.match(openStageGuardSql("qa_rnd_review"), /workflow_status = 'qa_rnd_review'/);
  assert.doesNotMatch(openStageGuardSql("qa_rnd_review"), /quotation_tasks/);
});

test("Hoàn thành: lưu chen giữa lúc kiểm và lúc ghi → 409; mọi câu ghi so dấu vân tay đọc trước khi kiểm", async () => {
  onValidate = () => {
    dataHash = "after";
  };
  const res = await completeTask({}, row, "executor_consolidation");
  assert.equal(res.statusCode, 409);
  assert.match(res.body, /Data changed/);
  const writes = txn.filter((s) => /UPDATE/.test(s.text) && !/FOR UPDATE/.test(s.text));
  assert.equal(writes.length, 2);
  for (const { text, params } of writes) {
    assert.match(text, /md5\(concat\([\s\S]*quotation_line_execution[\s\S]*quotation_executor_consolidation/);
    assert.ok(params.includes("before"));
  }
});
