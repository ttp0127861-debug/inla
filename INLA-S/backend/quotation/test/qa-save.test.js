const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// PUT /quotations/{code}/qa — QA lưu mọi dòng trong một lần (QUO-06, khuôn node workflow):
// quyền, cổng trạng thái, tập dòng, includesQaDetail, atomic, bỏ qua dòng không đổi, luật QA.
const { QA_LINE_COLUMN_MAP } = require("../src/services/qaLineColumns");

let quotationRow;
let layerCounts; // Map<lineNumber, layer_count>
let qaRows; // Map<lineNumber, row DB snake_case>
let txns; // mỗi phần tử: mảng câu UPDATE của một transaction

db.isDatabaseConfigured = () => true;
db.query = async (text) => {
  if (/SELECT line_number, layer_count FROM quotation_line_items/.test(text)) {
    return { rows: [...layerCounts].map(([line_number, layer_count]) => ({ line_number, layer_count })) };
  }
  if (/FROM quotation_line_items_qa/.test(text)) {
    return { rows: [...qaRows.values()].sort((a, b) => a.line_number - b.line_number) };
  }
  if (/quotations/.test(text)) return { rows: quotationRow ? [quotationRow] : [] };
  throw new Error(`Unexpected query: ${text.slice(0, 120)}`);
};
db.runWithRequestContext = async (_e, fn) => {
  const stmts = fn({ query: (text, params) => ({ text, params }) });
  txns.push(stmts);
  // Áp UPDATE vào "DB" giả để response đọc lại đúng dữ liệu đã lưu.
  for (const { params } of stmts) {
    const [, lineNumber, ...values] = params;
    const row = { line_number: lineNumber };
    QA_LINE_COLUMN_MAP.forEach(([, col], i) => {
      row[col] = values[i];
    });
    qaRows.set(lineNumber, row);
  }
  return [];
};

const { putQa } = require("../src/handlers/payloads");
const { handler } = require("../src/index");

const CODE = "QUO-261207-001-01";

function validLine(lineNumber = 1, overrides = {}) {
  return {
    lineNumber,
    includesQaDetail: true,
    runBurstStandard: "8 kgf/cm²",
    runCompressionStandard: "350 kgf",
    runMoistureResistance: "Chống thấm 2 mặt",
    runMoistureResistanceTc: 140,
    runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["150", "110", "150"] }],
    ...overrides,
  };
}

function skip(lineNumber) {
  return { lineNumber, includesQaDetail: false };
}

function eventFor(role, body, { claims = true } = {}) {
  return {
    pathParameters: { code: CODE },
    body: JSON.stringify(body),
    requestContext: claims ? { authorizer: { jwt: { claims: { sub: "u", "cognito:groups": role } } } } : {},
    ...(claims ? { __principal: { username: "u@x.vn", role, groups: [role] } } : {}),
  };
}

/** Mảng UPDATE đã chạy (mọi transaction). */
const updates = () => txns.flat();
const paramIdx = (key) => 2 + QA_LINE_COLUMN_MAP.findIndex(([k]) => k === key);

test.beforeEach(() => {
  quotationRow = { quotation_code: CODE, workflow_status: "qa_rnd_review", current_cycle_id: "c1" };
  layerCounts = new Map([
    [1, 3],
    [2, 3],
  ]);
  qaRows = new Map([
    [1, { line_number: 1 }],
    [2, { line_number: 2, run_burst_standard: "cũ" }],
  ]);
  txns = [];
});

test("QA lưu nhiều dòng hợp lệ → 200, một transaction, ghi đúng cột", async () => {
  const res = await putQa(eventFor("QA", { lineItems: [validLine(1), validLine(2, { runBurstStandard: "9" })] }));
  assert.equal(res.statusCode, 200);
  assert.equal(txns.length, 1);
  assert.equal(txns[0].length, 2);
  const [first] = txns[0];
  assert.equal(first.params[1], 1);
  assert.equal(first.params[paramIdx("runMoistureResistance")], "Chống thấm 2 mặt");
  assert.equal(first.params[paramIdx("runMoistureResistanceTc")], 140);
  const sets = JSON.parse(first.params[paramIdx("runPaperStructures")]);
  assert.deepEqual(sets[0].paperTypes, ["K", "M", "K", "", "", "", ""]);
  const body = JSON.parse(res.body);
  assert.deepEqual(
    body.lineItems.map((l) => [l.lineNumber, l.runBurstStandard, l.runMoistureResistanceTc]),
    [
      [1, "8 kgf/cm²", 140],
      [2, "9", 140],
    ]
  );
  assert.equal("qaLineData" in body, false);
  assert.equal("quotation" in body, false);
});

test("includesQaDetail mặc định true: dòng không gửi cờ vẫn bị kiểm luật và được ghi", async () => {
  const { includesQaDetail, ...noFlag } = validLine(1);
  void includesQaDetail;
  let res = await putQa(eventFor("QA", { lineItems: [noFlag, skip(2)] }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(updates().map((u) => u.params[1]), [1]);

  txns = [];
  res = await putQa(eventFor("QA", { lineItems: [{ lineNumber: 1 }, skip(2)] }));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 1 — Nhập Bục/);
  assert.equal(updates().length, 0);
});

test("includesQaDetail false: giữ dữ liệu, không kiểm luật, bỏ qua field gửi kèm; response không có dòng đó", async () => {
  const res = await putQa(
    eventFor("QA", { lineItems: [validLine(1), { ...skip(2), runBurstStandard: "", runPaperStructures: "rác" }] })
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(updates().map((u) => u.params[1]), [1]);
  assert.equal(qaRows.get(2).run_burst_standard, "cũ");
  assert.deepEqual(JSON.parse(res.body).lineItems.map((l) => l.lineNumber), [1]);
});

test("mọi dòng false → 200, không mở transaction, lineItems rỗng", async () => {
  const res = await putQa(eventFor("QA", { lineItems: [skip(1), skip(2)] }));
  assert.equal(res.statusCode, 200);
  assert.equal(txns.length, 0);
  assert.deepEqual(JSON.parse(res.body), { lineItems: [] });
});

test("dòng gửi true nhưng giống hệt DB → không UPDATE dòng đó (audit sạch), vẫn có trong response", async () => {
  await putQa(eventFor("QA", { lineItems: [validLine(1), validLine(2)] }));
  assert.equal(updates().length, 2);

  txns = [];
  // Cùng dữ liệu, khác cách gõ (khoảng trắng, TC dạng chuỗi, lớp N+1..7 rỗng) → vẫn coi là không đổi.
  const same = validLine(1, {
    runBurstStandard: "  8 kgf/cm²  ",
    runMoistureResistanceTc: "140",
    runPaperStructures: [{ paperTypes: ["K", "M", "K", "", ""], basisWeights: ["150", "110", "150"] }],
  });
  let res = await putQa(eventFor("QA", { lineItems: [same, validLine(2)] }));
  assert.equal(res.statusCode, 200);
  assert.equal(txns.length, 0);
  assert.deepEqual(JSON.parse(res.body).lineItems.map((l) => l.lineNumber), [1, 2]);

  res = await putQa(eventFor("QA", { lineItems: [same, validLine(2, { runQaNote: "mới" })] }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(updates().map((u) => u.params[1]), [2]);
});

test("atomic: dòng 1 đúng, dòng 2 sai → 400 nêu dòng 2, không ghi dòng nào", async () => {
  const res = await putQa(
    eventFor("QA", { lineItems: [validLine(1), validLine(2, { runCompressionStandard: " " })] })
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 2 — Nhập Nén/);
  assert.equal(txns.length, 0);
});

const lineSetCases = [
  ["thiếu dòng", () => [validLine(1)], /missing lineNumber 2/],
  ["thừa dòng không tồn tại", () => [validLine(1), validLine(2), validLine(3)], /unknown lineNumber 3/],
  ["trùng lineNumber", () => [validLine(1), validLine(1)], /Duplicate lineNumber 1/],
  ["lineNumber = 0", () => [validLine(0), validLine(2)], /lineItems\[0\]\.lineNumber/],
  ["lineNumber chuỗi", () => [{ ...validLine(1), lineNumber: "1" }, validLine(2)], /lineItems\[0\]\.lineNumber/],
  ["lineNumber 1.5", () => [{ ...validLine(1), lineNumber: 1.5 }, validLine(2)], /lineItems\[0\]\.lineNumber/],
  ["includesQaDetail không phải boolean", () => [validLine(1, { includesQaDetail: "false" }), skip(2)], /includesQaDetail/],
  ["phần tử không phải object", () => [validLine(1), "2"], /lineItems\[1\]/],
  ["lineItems rỗng", () => [], /missing lineNumber 1/],
];
for (const [name, build, message] of lineSetCases) {
  test(`tập dòng: ${name} → 400, không ghi`, async () => {
    const res = await putQa(eventFor("QA", { lineItems: build() }));
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
    assert.match(res.body, message);
    assert.equal(txns.length, 0);
  });
}

for (const [name, body] of [
  ["body là mảng", [validLine(1)]],
  ["thiếu lineItems", {}],
  ["dùng tên cũ qaLineData", { qaLineData: [validLine(1), validLine(2)] }],
  ["lineItems không phải mảng", { lineItems: {} }],
]) {
  test(`body sai: ${name} → 400 (qua route), không ghi`, async () => {
    const res = await handler({ ...eventFor("QA", body), routeKey: "PUT /quotations/{code}/qa" });
    assert.equal(res.statusCode, 400);
    assert.match(res.body, /VALIDATION_ERROR/);
    assert.equal(txns.length, 0);
  });
}

for (const role of ["R&D", "ADMIN", "SALES", "EXECUTOR", "DIRECTOR", "ACCOUNTING"]) {
  test(`${role} PUT /qa → 403, không ghi`, async () => {
    const res = await putQa(eventFor(role, { lineItems: [validLine(1), validLine(2)] }));
    assert.equal(res.statusCode, 403);
    assert.equal(txns.length, 0);
  });
}

test("không token → 401", async () => {
  const res = await putQa(eventFor("QA", { lineItems: [validLine(1), validLine(2)] }, { claims: false }));
  assert.equal(res.statusCode, 401);
  assert.equal(txns.length, 0);
});

test("báo giá không tồn tại → 404", async () => {
  quotationRow = null;
  const res = await putQa(eventFor("QA", { lineItems: [validLine(1), validLine(2)] }));
  assert.equal(res.statusCode, 404);
});

for (const status of ["draft", "executor_consolidation", "director_review", "approved", "cancelled"]) {
  test(`QA lưu khi báo giá ở ${status} → ${status === "draft" ? 404 : 409}; body sai vẫn là 409, không phải 400`, async () => {
    quotationRow = { ...quotationRow, workflow_status: status };
    // draft không đọc được với QA → 404; các trạng thái khác → 409 trước khi kiểm body.
    const expected = status === "draft" ? 404 : 409;
    let res = await putQa(eventFor("QA", { lineItems: [validLine(1), validLine(2)] }));
    assert.equal(res.statusCode, expected);
    res = await putQa(eventFor("QA", { lineItems: [validLine(1)] }));
    assert.equal(res.statusCode, expected);
    assert.equal(txns.length, 0);
  });
}

test("route theo dòng PUT .../line-items/{lineNumber}/qa đã bỏ → 404 Route not found", async () => {
  const res = await handler({
    ...eventFor("QA", validLine(1)),
    pathParameters: { code: CODE, lineNumber: "1" },
    routeKey: "PUT /quotations/{code}/line-items/{lineNumber}/qa",
  });
  assert.equal(res.statusCode, 404);
  assert.match(res.body, /Route not found/);
  assert.equal(txns.length, 0);
});

const invalidCases = [
  ["thiếu Bục", { runBurstStandard: "  " }, /Dòng 1 — Nhập Bục/],
  ["thiếu Nén", { runCompressionStandard: null }, /Dòng 1 — Nhập Nén/],
  ["thiếu Chống thấm", { runMoistureResistance: "" }, /Chọn Chống thấm/],
  ["Chống thấm ngoài danh sách", { runMoistureResistance: "Chống thấm 3 mặt" }, /Chống thấm không hợp lệ/],
  ["có chống thấm nhưng thiếu TC", { runMoistureResistanceTc: null }, /Nhập TC chống thấm/],
  ["TC = 0", { runMoistureResistanceTc: 0 }, /Nhập TC chống thấm/],
  ["TC âm", { runMoistureResistanceTc: -5 }, /lineItems\[0\]\.runMoistureResistanceTc/],
  ["TC không phải số", { runMoistureResistanceTc: "abc" }, /lineItems\[0\]\.runMoistureResistanceTc/],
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
  ["runPaperStructures không phải mảng", { runPaperStructures: "K" }, /lineItems\[0\]\.runPaperStructures/],
];

for (const [name, overrides, message] of invalidCases) {
  test(`luật khi lưu: ${name} → 400, không ghi`, async () => {
    const res = await putQa(eventFor("QA", { lineItems: [validLine(1, overrides), skip(2)] }));
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
    assert.match(res.body, message);
    assert.equal(txns.length, 0);
  });
}

test("Không chống thấm + TC null → 200; TC lưu null", async () => {
  const res = await putQa(
    eventFor("QA", {
      lineItems: [validLine(1, { runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: null }), skip(2)],
    })
  );
  assert.equal(res.statusCode, 200);
  assert.equal(updates()[0].params[paramIdx("runMoistureResistanceTc")], null);
});

test("dòng 7 lớp: cần đủ 7 lớp; dòng chưa có số lớp hợp lệ → 400", async () => {
  layerCounts.set(1, 7);
  let res = await putQa(eventFor("QA", { lineItems: [validLine(1), skip(2)] }));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /lớp 4: nhập loại giấy/);
  layerCounts.set(1, null);
  res = await putQa(eventFor("QA", { lineItems: [validLine(1), skip(2)] }));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Số lớp/);
});

const layersStructure = (n) => ({
  paperTypes: Array.from({ length: n }, (_, i) => `K${i + 1}`),
  basisWeights: Array.from({ length: n }, () => "150"),
});

for (const n of [2, 5]) {
  test(`dòng ${n} lớp: đủ ${n} lớp → 200 và lưu đúng ${n} lớp; thiếu lớp ${n} hoặc dư lớp ${n + 1} → 400`, async () => {
    layerCounts.set(1, n);
    let res = await putQa(eventFor("QA", { lineItems: [validLine(1, { runPaperStructures: [layersStructure(n)] }), skip(2)] }));
    assert.equal(res.statusCode, 200);
    const saved = JSON.parse(updates()[0].params[paramIdx("runPaperStructures")]);
    assert.equal(saved[0].paperTypes.filter(Boolean).length, n);

    txns = [];
    const short = layersStructure(n);
    short.paperTypes[n - 1] = "";
    res = await putQa(eventFor("QA", { lineItems: [validLine(1, { runPaperStructures: [short] }), skip(2)] }));
    assert.equal(res.statusCode, 400);
    assert.match(res.body, new RegExp(`lớp ${n}: nhập loại giấy`));

    const extra = layersStructure(n + 1);
    res = await putQa(eventFor("QA", { lineItems: [validLine(1, { runPaperStructures: [extra] }), skip(2)] }));
    assert.equal(res.statusCode, 400);
    assert.match(res.body, new RegExp(`lớp ${n + 1}: phải để trống \\(dòng có ${n} lớp\\)`));
    assert.equal(txns.length, 0);
  });
}

test("5 kết cấu giấy qua PUT → 200, lưu đủ 5; 6 kết cấu → 400", async () => {
  const five = Array.from({ length: 5 }, () => layersStructure(3));
  let res = await putQa(eventFor("QA", { lineItems: [validLine(1, { runPaperStructures: five }), skip(2)] }));
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(updates()[0].params[paramIdx("runPaperStructures")]).length, 5);
  const body = JSON.parse(res.body);
  assert.equal(body.lineItems[0].runPaperStructures.length, 5);

  txns = [];
  res = await putQa(eventFor("QA", { lineItems: [validLine(1, { runPaperStructures: [...five, layersStructure(3)] }), skip(2)] }));
  assert.equal(res.statusCode, 400);
  assert.equal(txns.length, 0);
});

test("dòng có số lớp chưa hợp lệ nhưng gửi includesQaDetail false → không chặn lưu dòng khác", async () => {
  layerCounts.set(2, null);
  const res = await putQa(eventFor("QA", { lineItems: [validLine(1), skip(2)] }));
  assert.equal(res.statusCode, 200);
});

test("client cũ gửi field đã xóa → bỏ qua, không ghi field đó", async () => {
  const res = await putQa(
    eventFor("QA", {
      lineItems: [validLine(1, { qualityAssessmentResult: "Đạt", kcgQaSxProposal1: "x", burstStandard: "1" }), skip(2)],
    })
  );
  assert.equal(res.statusCode, 200);
  assert.equal(updates()[0].params.length, 2 + QA_LINE_COLUMN_MAP.length);
  assert.ok(!QA_LINE_COLUMN_MAP.some(([k]) => ["qualityAssessmentResult", "kcgQaSxProposal1", "burstStandard"].includes(k)));
});
