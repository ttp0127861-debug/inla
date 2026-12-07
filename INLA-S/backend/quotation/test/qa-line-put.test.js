const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// PUT /quotations/{code}/line-items/{n}/qa — quyền, cổng trạng thái, luật QA khi lưu (QUO-06).
let quotationRow;
let layerCount;
let updates;
db.query = async (text) => {
  if (/FROM quotation_line_items\s+WHERE quotation_code = \$1 AND line_number = \$2/.test(text) && /layer_count/.test(text)) {
    return { rows: layerCount === undefined ? [] : [{ layer_count: layerCount }] };
  }
  if (/FROM quotation_line_items_qa/.test(text)) {
    return { rows: [{ line_number: 1, run_burst_standard: "8", run_moisture_resistance_tc: "140.00" }] };
  }
  if (/quotations/.test(text)) return { rows: quotationRow ? [quotationRow] : [] };
  throw new Error(`Unexpected query: ${text.slice(0, 120)}`);
};
db.runWithRequestContext = async (_e, fn) => {
  const stmt = fn({ query: (text, params) => ({ text, params }) });
  updates.push(stmt);
  return [];
};
const { putQa } = require("../src/handlers/lineItems");
const { QA_LINE_COLUMN_MAP } = require("../src/services/qaLineColumns");

const CODE = "QUO-261207-001-01";

function validBody(overrides = {}) {
  return {
    lineNumber: 1,
    runBurstStandard: "8 kgf/cm²",
    runCompressionStandard: "350 kgf",
    runMoistureResistance: "Chống thấm 2 mặt",
    runMoistureResistanceTc: 140,
    runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["150", "110", "150"] }],
    ...overrides,
  };
}

function eventFor(role, body = validBody(), { claims = true } = {}) {
  return {
    pathParameters: { code: CODE, lineNumber: "1" },
    body: JSON.stringify(body),
    requestContext: claims ? { authorizer: { jwt: { claims: { sub: "u", "cognito:groups": role } } } } : {},
    ...(claims ? { __principal: { username: "u@x.vn", role, groups: [role] } } : {}),
  };
}

test.beforeEach(() => {
  quotationRow = { quotation_code: CODE, workflow_status: "qa_rnd_review", current_cycle_id: "c1" };
  layerCount = 3;
  updates = [];
});

test("QA lưu dòng hợp lệ → 200, ghi đúng các cột QA", async () => {
  const res = await putQa(eventFor("QA"));
  assert.equal(res.statusCode, 200);
  assert.equal(updates.length, 1);
  const params = updates[0].params;
  const idx = (key) => 2 + QA_LINE_COLUMN_MAP.findIndex(([k]) => k === key);
  assert.equal(params[idx("runMoistureResistance")], "Chống thấm 2 mặt");
  assert.equal(params[idx("runMoistureResistanceTc")], 140);
  const sets = JSON.parse(params[idx("runPaperStructures")]);
  assert.deepEqual(sets[0].paperTypes, ["K", "M", "K", "", "", "", ""]);
  assert.equal(JSON.parse(res.body).runMoistureResistanceTc, 140);
});

for (const role of ["R&D", "ADMIN", "SALES", "EXECUTOR", "DIRECTOR"]) {
  test(`${role} PUT .../qa → 403, không ghi`, async () => {
    const res = await putQa(eventFor(role));
    assert.equal(res.statusCode, 403);
    assert.equal(updates.length, 0);
  });
}

test("không token → 401", async () => {
  const res = await putQa(eventFor("QA", validBody(), { claims: false }));
  assert.equal(res.statusCode, 401);
  assert.equal(updates.length, 0);
});

for (const status of ["draft", "executor_consolidation", "director_review", "approved"]) {
  test(`QA lưu khi báo giá ở ${status} → 409`, async () => {
    quotationRow = { ...quotationRow, workflow_status: status };
    const res = await putQa(eventFor("QA"));
    // draft không đọc được với QA → 404; các trạng thái khác → 409.
    assert.equal(res.statusCode, status === "draft" ? 404 : 409);
    assert.equal(updates.length, 0);
  });
}

test("dòng không tồn tại → 404", async () => {
  layerCount = undefined;
  const res = await putQa(eventFor("QA"));
  assert.equal(res.statusCode, 404);
});

const invalidCases = [
  ["thiếu Bục", { runBurstStandard: "  " }, /Dòng 1 — Nhập Bục/],
  ["thiếu Nén", { runCompressionStandard: null }, /Dòng 1 — Nhập Nén/],
  ["thiếu Chống thấm", { runMoistureResistance: "" }, /Chọn Chống thấm/],
  ["Chống thấm ngoài danh sách", { runMoistureResistance: "Chống thấm 3 mặt" }, /Chống thấm không hợp lệ/],
  ["có chống thấm nhưng thiếu TC", { runMoistureResistanceTc: null }, /Nhập TC chống thấm/],
  ["TC = 0", { runMoistureResistanceTc: 0 }, /Nhập TC chống thấm/],
  [
    "Không chống thấm mà vẫn gửi TC",
    { runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: 10 },
    /TC chống thấm phải để trống/,
  ],
  ["0 kết cấu (mảng rỗng)", { runPaperStructures: [] }, /ít nhất 1 kết cấu giấy/],
  ["0 kết cấu (null)", { runPaperStructures: null }, /ít nhất 1 kết cấu giấy/],
  ["0 kết cấu (thiếu key)", { runPaperStructures: undefined }, /ít nhất 1 kết cấu giấy/],
  [
    "6 kết cấu",
    { runPaperStructures: Array.from({ length: 6 }, () => ({ paperTypes: ["K", "M", "K"], basisWeights: ["1", "2", "3"] })) },
    /Tối đa 5 kết cấu giấy/,
  ],
  [
    "thiếu loại giấy lớp 2 của kết cấu 2",
    {
      runPaperStructures: [
        { paperTypes: ["K", "M", "K"], basisWeights: ["1", "2", "3"] },
        { paperTypes: ["K", " ", "K"], basisWeights: ["1", "2", "3"] },
      ],
    },
    /Dòng 1 — Kết cấu giấy 2, lớp 2: nhập loại giấy/,
  ],
  [
    "thiếu định lượng lớp 3",
    { runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["1", "2"] }] },
    /Kết cấu giấy 1, lớp 3: nhập định lượng/,
  ],
  [
    "có dữ liệu ở lớp N+1",
    { runPaperStructures: [{ paperTypes: ["K", "M", "K", "X"], basisWeights: ["1", "2", "3"] }] },
    /Kết cấu giấy 1, lớp 4: phải để trống \(dòng có 3 lớp\)/,
  ],
  [
    "hơn 7 lớp",
    { runPaperStructures: [{ paperTypes: ["K", "M", "K", "", "", "", "", ""], basisWeights: ["1", "2", "3"] }] },
    /tối đa 7 lớp/,
  ],
];

for (const [name, overrides, message] of invalidCases) {
  test(`luật khi lưu: ${name} → 400, không ghi`, async () => {
    const res = await putQa(eventFor("QA", validBody(overrides)));
    assert.equal(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.equal(body.code ?? body.error?.code, "VALIDATION_ERROR");
    assert.match(res.body, message);
    assert.equal(updates.length, 0);
  });
}

test("Không chống thấm + TC null → 200; TC lưu null", async () => {
  const res = await putQa(eventFor("QA", validBody({ runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: null })));
  assert.equal(res.statusCode, 200);
  const idx = 2 + QA_LINE_COLUMN_MAP.findIndex(([k]) => k === "runMoistureResistanceTc");
  assert.equal(updates[0].params[idx], null);
});

test("dòng 7 lớp: cần đủ 7 lớp; dòng chưa có số lớp hợp lệ → 400", async () => {
  layerCount = 7;
  let res = await putQa(eventFor("QA"));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /lớp 4: nhập loại giấy/);
  layerCount = null;
  res = await putQa(eventFor("QA"));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Số lớp/);
});

test("client cũ gửi field đã xóa → bỏ qua, không ghi field đó", async () => {
  const res = await putQa(
    eventFor("QA", validBody({ qualityAssessmentResult: "Đạt", kcgQaSxProposal1: "x", burstStandard: "1" }))
  );
  assert.equal(res.statusCode, 200);
  assert.equal(updates[0].params.length, 2 + QA_LINE_COLUMN_MAP.length);
  assert.ok(!QA_LINE_COLUMN_MAP.some(([k]) => ["qualityAssessmentResult", "kcgQaSxProposal1", "burstStandard"].includes(k)));
});

test("TC không phải số → 400", async () => {
  const res = await putQa(eventFor("QA", validBody({ runMoistureResistanceTc: "abc" })));
  assert.equal(res.statusCode, 400);
  assert.equal(updates.length, 0);
});
