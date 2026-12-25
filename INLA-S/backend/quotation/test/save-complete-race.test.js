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
  if (/NOT EXISTS/.test(text)) return { rows: [] }; // mọi dòng đã có file R&D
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

// Luật đủ QA/R&D có test riêng; ở đây chỉ cần điểm chen lần lưu trong lúc kiểm (gắn trước khi nạp tasks.js).
const qaRnd = require("../src/services/qaRndLinePayload");
qaRnd.validateQaCompleteForQuotation = async () => {
  onValidate?.();
  return null;
};
qaRnd.validateRndCompleteForQuotation = async () => null;

const { updateQa, updateRnd, updateExecutorConsolidation } = require("../src/services/payloads");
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

const qaLine = {
  lineNumber: 1,
  runBurstStandard: "8 kgf/cm²",
  runCompressionStandard: "350 kgf",
  runMoistureResistance: "Chống thấm 2 mặt",
  runMoistureResistanceTc: 140,
  runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["150", "110", "150"] }],
};
const rndLine = {
  lineNumber: 1,
  printingPlateCost: 1500000,
  dieCost: 0,
  productionPlan: "in > sóng > bế",
  palletCartonsPerLayer: 12,
  palletLayers: 5,
  palletWrapRounds: 0,
  fluteKind: "BC",
  printPlates: [{ plateNo: 1, colorSystem: "PMS 186C", trame: "60", anilox: "800" }],
};

for (const [name, save, line, tables] of [
  ["QA", updateQa, qaLine, ["quotation_line_items_qa"]],
  ["R&D", updateRnd, rndLine, ["quotation_line_items_rnd", "quotation_line_items_rnd_print_plates"]],
]) {
  test(`PUT ${name} khi bước đóng sau cổng đầu: khóa dòng trước, mọi UPDATE có điều kiện, trả 409`, async () => {
    stageOpen = false;
    const res = await save({}, { ...row, workflow_status: "qa_rnd_review" }, { lineItems: [line] });
    assert.equal(res.statusCode, 409);
    const [lock, ...updates] = txn;
    assert.match(lock.text, /workflow_status = 'qa_rnd_review'[\s\S]*FOR UPDATE OF q/);
    assert.deepEqual(updates.map((s) => s.text.match(/UPDATE (\w+)/)[1]), tables);
    for (const { text } of updates) assert.match(text, /workflow_status = 'qa_rnd_review'/);
  });
}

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

test("Hoàn thành qa_rnd_review: lưu chen giữa lúc kiểm và lúc ghi → 409; done, capture, moved so dấu vân tay", async () => {
  onValidate = () => {
    dataHash = "after";
  };
  const res = await completeTask({}, { ...row, workflow_status: "qa_rnd_review" }, "qa_rnd_review");
  assert.equal(res.statusCode, 409);
  assert.match(res.body, /Data changed/);
  const [, ...writes] = txn;
  assert.equal(writes.length, 3);
  const [done, capture, moved] = writes;
  assert.match(done.text, /WITH done AS/);
  assert.match(capture.text, /FROM quotation_attachments a/);
  assert.match(moved.text, /WITH moved AS/);
  for (const { text, params } of writes) {
    const guard = text.match(/md5\(concat\([\s\S]*?\)\) = \$(\d+)/);
    assert.ok(guard, text);
    for (const table of ["qa", "rnd", "rnd_print_plates"]) {
      assert.match(guard[0], new RegExp(`FROM quotation_line_items_${table} d `));
    }
    assert.equal(params[guard[1] - 1], "before");
  }
});
