const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

// PUT /quotations/{code}/rnd — R&D lưu mọi dòng trong một lần (QUO-07, cùng khuôn với QA):
// quyền, cổng trạng thái, tập dòng, includesRndDetail, atomic, bỏ qua dòng không đổi, luật R&D, bảng in P1–P7.
const { RND_LINE_COLUMN_MAP } = require("../src/services/rndLineColumns");

let quotationRow;
let lineNumbers;
let rndRows; // Map<lineNumber, row DB snake_case>
let plateRows; // Map<lineNumber, row[] DB>
let attachmentQueries = [];
let attachmentRows = [];
let txns; // mỗi phần tử: mảng câu lệnh của một transaction

db.isDatabaseConfigured = () => true;
db.query = async (text, params) => {
  if (/SELECT line_number FROM quotation_line_items/.test(text)) {
    return { rows: lineNumbers.map((line_number) => ({ line_number })) };
  }
  const oneLine = /line_number = \$2/.test(text) ? params[1] : null;
  if (/FROM quotation_attachments/.test(text)) {
    attachmentQueries.push({ text, params });
    return { rows: attachmentRows.filter((r) => r.line_number === oneLine) };
  }
  if (/FROM quotation_line_items_rnd_print_plates/.test(text)) {
    const rows = [...plateRows].flatMap(([line_number, list]) => list.map((r) => ({ line_number, ...r })));
    return { rows: oneLine == null ? rows : rows.filter((r) => r.line_number === oneLine) };
  }
  if (/FROM quotation_line_items_rnd/.test(text)) {
    const rows = [...rndRows.values()].sort((a, b) => a.line_number - b.line_number);
    return { rows: oneLine == null ? rows : rows.filter((r) => r.line_number === oneLine) };
  }
  if (/FROM quotation_line_items\b/.test(text) && oneLine != null) {
    return { rows: lineNumbers.includes(oneLine) ? [{ one: 1 }] : [] };
  }
  if (/quotations/.test(text)) return { rows: quotationRow ? [quotationRow] : [] };
  throw new Error(`Unexpected query: ${text.slice(0, 120)} ${JSON.stringify(params)}`);
};
db.runWithRequestContext = async (_e, fn) => {
  // Câu đầu là khóa dòng `quotations` (bước còn mở); `txns` chỉ giữ các câu UPDATE.
  const [, ...stmts] = fn({ query: (text, params) => ({ text, params }) });
  txns.push(stmts);
  // Áp câu lệnh vào "DB" giả để response đọc lại đúng dữ liệu đã lưu.
  for (const { text, params } of stmts) {
    if (/UPDATE quotation_line_items_rnd_print_plates/.test(text)) {
      plateRows.set(params[1], JSON.parse(params[2]));
    } else {
      const [, lineNumber, ...values] = params;
      const row = { line_number: lineNumber };
      RND_LINE_COLUMN_MAP.forEach(([, col], i) => {
        row[col] = values[i];
      });
      rndRows.set(lineNumber, row);
    }
  }
  return [{ rows: [{}] }];
};

const { putRnd } = require("../src/handlers/payloads");
const { handler } = require("../src/index");

const CODE = "QUO-261207-001-001";

function validLine(lineNumber = 1, overrides = {}) {
  return {
    lineNumber,
    includesRndDetail: true,
    printingPlateCost: 1500000,
    dieCost: 0,
    productionPlan: "in > sóng > bế",
    palletCartonsPerLayer: 12,
    palletLayers: 5,
    palletWrapRounds: 0,
    fluteKind: "BC",
    printPlates: [{ plateNo: 1, colorSystem: "PMS 186C", trame: "60", anilox: "800" }],
    ...overrides,
  };
}

const skip = (lineNumber) => ({ lineNumber, includesRndDetail: false });

function eventFor(role, body, { claims = true } = {}) {
  return {
    pathParameters: { code: CODE },
    body: JSON.stringify(body),
    requestContext: claims ? { authorizer: { jwt: { claims: { sub: "u", "cognito:groups": role } } } } : {},
    ...(claims ? { __principal: { username: "u@x.vn", role, groups: [role] } } : {}),
  };
}

const rndUpdates = () => txns.flat().filter((s) => !/print_plates/.test(s.text));
const plateUpdates = () => txns.flat().filter((s) => /print_plates/.test(s.text));
const paramIdx = (key) => 2 + RND_LINE_COLUMN_MAP.findIndex(([k]) => k === key);

test.beforeEach(() => {
  quotationRow = { quotation_code: CODE, workflow_status: "qa_rnd_review", current_cycle_id: "c1" };
  lineNumbers = [1, 2];
  rndRows = new Map([
    [1, { line_number: 1, printing_plate_cost: "0", die_cost: "0", pallet_wrap_rounds: 0 }],
    [2, { line_number: 2, printing_plate_cost: "0", die_cost: "0", rnd_note: "cũ", pallet_wrap_rounds: 0 }],
  ]);
  plateRows = new Map();
  txns = [];
});

test("R&D lưu nhiều dòng hợp lệ → 200, một transaction, ghi cột và 7 bảng in", async () => {
  const res = await putRnd(eventFor("R&D", { lineItems: [validLine(1), validLine(2, { dieCost: 250000 })] }));
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(txns.length, 1);
  assert.equal(rndUpdates().length, 2);
  assert.equal(plateUpdates().length, 2);
  const [first] = rndUpdates();
  assert.equal(first.params[1], 1);
  assert.equal(first.params[paramIdx("printingPlateCost")], 1500000);
  assert.equal(first.params[paramIdx("productionPlan")], "in > sóng > bế");
  assert.equal(first.params[paramIdx("fluteKind")], "BC");
  assert.equal(first.params[paramIdx("rndNote")], null, "field vắng → null (ghi đè toàn bộ)");
  const plates = JSON.parse(plateUpdates()[0].params[2]);
  assert.equal(plates.length, 7);
  assert.deepEqual(plates[0], {
    plate_no: 1,
    color_system: "PMS 186C",
    formula_composition: null,
    quota: null,
    trame: "60",
    anilox: "800",
  });
  assert.equal(plates[6].plate_no, 7);
  const body = JSON.parse(res.body);
  assert.deepEqual(
    body.lineItems.map((l) => [l.lineNumber, l.printingPlateCost, l.dieCost]),
    [
      [1, 1500000, 0],
      [2, 1500000, 250000],
    ]
  );
  assert.equal(body.lineItems[0].printPlates.length, 7);
  assert.equal(body.lineItems[0].printPlates[0].colorSystem, "PMS 186C");
  assert.equal("rndLineData" in body, false);
  assert.equal("quotation" in body, false);
});

test("includesRndDetail mặc định true: dòng không gửi cờ vẫn bị kiểm luật", async () => {
  const { includesRndDetail, ...noFlag } = validLine(1);
  void includesRndDetail;
  let res = await putRnd(eventFor("R&D", { lineItems: [noFlag, skip(2)] }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(rndUpdates().map((u) => u.params[1]), [1]);

  txns = [];
  res = await putRnd(eventFor("R&D", { lineItems: [{ lineNumber: 1 }, skip(2)] }));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 1 — Nhập Chi phí bản in/);
  assert.equal(txns.length, 0);
});

test("includesRndDetail false: giữ dữ liệu, không kiểm luật, bỏ qua field gửi kèm", async () => {
  const res = await putRnd(
    eventFor("R&D", { lineItems: [validLine(1), { ...skip(2), productionPlan: "", palletLayers: 99 }] })
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(rndUpdates().map((u) => u.params[1]), [1]);
  assert.equal(rndRows.get(2).rnd_note, "cũ");
  assert.deepEqual(JSON.parse(res.body).lineItems.map((l) => l.lineNumber), [1]);
});

test("mọi dòng false → 200, không mở transaction, lineItems rỗng", async () => {
  const res = await putRnd(eventFor("R&D", { lineItems: [skip(1), skip(2)] }));
  assert.equal(res.statusCode, 200);
  assert.equal(txns.length, 0);
  assert.deepEqual(JSON.parse(res.body), { lineItems: [] });
});

test("dòng gửi true nhưng giống hệt DB → không UPDATE (audit sạch), vẫn có trong response", async () => {
  await putRnd(eventFor("R&D", { lineItems: [validLine(1), validLine(2)] }));
  assert.equal(txns.length, 1);

  txns = [];
  const same = validLine(1, { productionPlan: "  in > sóng > bế  ", printingPlateCost: "1500000" });
  let res = await putRnd(eventFor("R&D", { lineItems: [same, validLine(2)] }));
  assert.equal(res.statusCode, 200);
  assert.equal(txns.length, 0);
  assert.deepEqual(JSON.parse(res.body).lineItems.map((l) => l.lineNumber), [1, 2]);

  res = await putRnd(
    eventFor("R&D", { lineItems: [same, validLine(2, { printPlates: [{ plateNo: 1, colorSystem: "PMS 186C", trame: "65", anilox: "800" }] })] })
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(rndUpdates().map((u) => u.params[1]), [2], "chỉ bảng in đổi vẫn tính là dòng đổi");
});

test("atomic: dòng 1 đúng, dòng 2 sai → 400 nêu dòng 2, không ghi dòng nào", async () => {
  const res = await putRnd(eventFor("R&D", { lineItems: [validLine(1), validLine(2, { productionPlan: " " })] }));
  assert.equal(res.statusCode, 400);
  assert.match(res.body, /Dòng 2 — Nhập Phương án sản xuất/);
  assert.equal(txns.length, 0);
});

const ruleCases = [
  ["thiếu chi phí bản in", { printingPlateCost: null }, /Chi phí bản in/],
  ["chi phí bản in âm", { printingPlateCost: -1 }, /Chi phí bản in/],
  ["thiếu chi phí khuôn", { dieCost: undefined }, /Chi phí khuôn bế/],
  ["chi phí không phải số", { dieCost: "abc" }, /lineItems\[0\]\.dieCost/],
  ["chi phí boolean", { dieCost: true }, /lineItems\[0\]\.dieCost/],
  ["thiếu phương án SX", { productionPlan: null }, /Phương án sản xuất/],
  ["số thùng/lớp 9", { palletCartonsPerLayer: 9 }, /10–16/],
  ["số thùng/lớp thiếu", { palletCartonsPerLayer: null }, /10–16/],
  ["số thùng/lớp thập phân", { palletCartonsPerLayer: 12.5 }, /lineItems\[0\]\.palletCartonsPerLayer/],
  ["số lớp 8", { palletLayers: 8 }, /4–7/],
  ["vòng màng 11", { palletWrapRounds: 11 }, /0–10/],
  ["vòng màng null", { palletWrapRounds: null }, /0–10/],
  ["text không phải chuỗi", { rndNote: { a: 1 } }, /lineItems\[0\]\.rndNote/],
  ["text có ký tự NUL", { finishGlue: "keo\u0000" }, /lineItems\[0\]\.finishGlue/],
  ["bảng in có ký tự NUL", { printPlates: [{ plateNo: 1, colorSystem: "Đỏ\u0000" }] }, /printPlates\[0\]\.colorSystem/],
  ["printPlates không phải mảng", { printPlates: "x" }, /lineItems\[0\]\.printPlates/],
  ["8 bảng in", { printPlates: Array.from({ length: 8 }, (_, i) => ({ plateNo: (i % 7) + 1 })) }, /printPlates/],
  ["plateNo 8", { printPlates: [{ plateNo: 8 }] }, /printPlates\[0\]\.plateNo/],
  ["plateNo trùng", { printPlates: [{ plateNo: 1 }, { plateNo: 1 }] }, /printPlates\[1\]\.plateNo/],
  ["anilox có chữ", { printPlates: [{ plateNo: 2, anilox: "80a" }] }, /P2: Anilox/],
  ["anilox 5 chữ số", { printPlates: [{ plateNo: 2, anilox: "12345" }] }, /P2: Anilox/],
  ["trame ngoài danh sách", { printPlates: [{ plateNo: 3, trame: "150 LPI" }] }, /P3: Trame/],
];
for (const [name, patch, message] of ruleCases) {
  test(`luật: ${name} → 400, không ghi`, async () => {
    const res = await putRnd(eventFor("R&D", { lineItems: [validLine(1, patch), skip(2)] }));
    assert.equal(res.statusCode, 400, res.body);
    assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
    assert.match(res.body, message);
    assert.equal(txns.length, 0);
  });
}

test("chi phí 0, vòng màng 0, trame 100, anilox 4 chữ số → 200", async () => {
  const res = await putRnd(
    eventFor("R&D", {
      lineItems: [validLine(1, { printingPlateCost: 0, printPlates: [{ plateNo: 7, trame: "100", anilox: "1200" }] }), skip(2)],
    })
  );
  assert.equal(res.statusCode, 200, res.body);
});

const lineSetCases = [
  ["thiếu dòng", () => [validLine(1)], /missing lineNumber 2/],
  ["thừa dòng không tồn tại", () => [validLine(1), validLine(2), validLine(3)], /unknown lineNumber 3/],
  ["trùng lineNumber", () => [validLine(1), validLine(1)], /Duplicate lineNumber 1/],
  ["lineNumber = 0", () => [validLine(0), validLine(2)], /lineItems\[0\]\.lineNumber/],
  ["lineNumber chuỗi", () => [{ ...validLine(1), lineNumber: "1" }, validLine(2)], /lineItems\[0\]\.lineNumber/],
  ["includesRndDetail không phải boolean", () => [validLine(1, { includesRndDetail: "false" }), skip(2)], /includesRndDetail/],
  ["phần tử không phải object", () => [validLine(1), "2"], /lineItems\[1\]/],
  ["lineItems rỗng", () => [], /missing lineNumber 1/],
];
for (const [name, build, message] of lineSetCases) {
  test(`tập dòng: ${name} → 400, không ghi`, async () => {
    const res = await putRnd(eventFor("R&D", { lineItems: build() }));
    assert.equal(res.statusCode, 400);
    assert.match(res.body, message);
    assert.equal(txns.length, 0);
  });
}

for (const [name, body] of [
  ["body là mảng", [validLine(1)]],
  ["thiếu lineItems", {}],
  ["dùng tên cũ rndLineData", { rndLineData: [validLine(1), validLine(2)] }],
  ["lineItems không phải mảng", { lineItems: {} }],
]) {
  test(`body sai: ${name} → 400 (qua route), không ghi`, async () => {
    const res = await handler({ ...eventFor("R&D", body), routeKey: "PUT /quotations/{code}/rnd" });
    assert.equal(res.statusCode, 400);
    assert.match(res.body, /VALIDATION_ERROR/);
    assert.equal(txns.length, 0);
  });
}

for (const role of ["QA", "ADMIN", "SALES", "EXECUTOR", "DIRECTOR", "ACCOUNTING"]) {
  test(`${role} PUT /rnd → 403, không ghi`, async () => {
    const res = await putRnd(eventFor(role, { lineItems: [validLine(1), validLine(2)] }));
    assert.equal(res.statusCode, 403);
    assert.equal(txns.length, 0);
  });
}

test("không token → 401", async () => {
  const res = await putRnd(eventFor("R&D", { lineItems: [validLine(1), validLine(2)] }, { claims: false }));
  assert.equal(res.statusCode, 401);
});

for (const status of ["draft", "executor_consolidation", "approved", "cancelled"]) {
  test(`R&D lưu khi báo giá ở ${status} → ${status === "draft" ? 404 : 409}, kể cả body sai`, async () => {
    quotationRow = { ...quotationRow, workflow_status: status };
    const expected = status === "draft" ? 404 : 409;
    let res = await putRnd(eventFor("R&D", { lineItems: [validLine(1), validLine(2)] }));
    assert.equal(res.statusCode, expected);
    res = await putRnd(eventFor("R&D", { lineItems: [validLine(1)] }));
    assert.equal(res.statusCode, expected);
    assert.equal(txns.length, 0);
  });
}

for (const routeKey of [
  "PUT /quotations/{code}/line-items/{lineNumber}/rnd",
  "GET /quotations/{code}/development-minutes",
  "PUT /quotations/{code}/development-minutes",
]) {
  test(`route đã bỏ ${routeKey} → 404 Route not found`, async () => {
    const res = await handler({
      ...eventFor("R&D", validLine(1)),
      pathParameters: { code: CODE, lineNumber: "1" },
      routeKey,
    });
    assert.equal(res.statusCode, 404);
    assert.match(res.body, /Route not found/);
    assert.equal(txns.length, 0);
  });
}

test("GET …/line-items/{n}/rnd trả printPlates đủ 7 bảng in", async () => {
  plateRows.set(1, [{ plate_no: 2, color_system: "X", trame: "55", anilox: "900" }]);
  const res = await handler({
    ...eventFor("R&D", null),
    pathParameters: { code: CODE, lineNumber: "1" },
    routeKey: "GET /quotations/{code}/line-items/{lineNumber}/rnd",
  });
  assert.equal(res.statusCode, 200, res.body);
  const body = JSON.parse(res.body);
  assert.equal(body.printPlates.length, 7);
  assert.equal(body.printPlates[1].colorSystem, "X");
  assert.equal(body.printPlates[0].colorSystem, null);
});

test("GET …/line-items/{n}/rnd trả attachments: file rnd đang sống của đúng dòng, mới nhất trước (như Sales)", async () => {
  attachmentQueries = [];
  attachmentRows = [
    { quotation_code: CODE, line_number: 1, section: "rnd", attachment: "b.pdf", object_key: "k/b.pdf", mime_type: "application/pdf", file_size_bytes: "10", uploaded_by: "rnd@example.com", uploaded_at: "2026-01-02" },
    { quotation_code: CODE, line_number: 1, section: "rnd", attachment: "a.pdf", object_key: "k/a.pdf", mime_type: "application/pdf", file_size_bytes: "5", uploaded_by: "rnd@example.com", uploaded_at: "2026-01-01" },
    { quotation_code: CODE, line_number: 2, section: "rnd", attachment: "other.pdf", object_key: "k/o.pdf", mime_type: "application/pdf", file_size_bytes: "5", uploaded_by: "rnd@example.com", uploaded_at: "2026-01-03" },
  ];
  try {
    const res = await handler({
      ...eventFor("R&D", null),
      pathParameters: { code: CODE, lineNumber: "1" },
      routeKey: "GET /quotations/{code}/line-items/{lineNumber}/rnd",
    });
    assert.equal(res.statusCode, 200, res.body);
    const body = JSON.parse(res.body);
    assert.deepEqual(body.attachments.map((a) => a.fileName), ["b.pdf", "a.pdf"]);
    assert.equal(body.attachments[0].storageKey, "k/b.pdf");
    assert.equal(body.printPlates.length, 7);
    assert.equal(attachmentQueries.length, 1);
    const { text, params } = attachmentQueries[0];
    assert.match(text, /section = 'rnd'::attachment_section_enum/);
    assert.match(text, /deleted_at IS NULL/);
    assert.match(text, /ORDER BY uploaded_at DESC, attachment ASC/);
    assert.deepEqual(params, [CODE, 1]);
  } finally {
    attachmentRows = [];
  }
});

// RND-C (chuyển từ IT it/tests/rnd/c-validation.spec.ts): mọi body sai → 400 VALIDATION_ERROR, không ghi gì.
// Giữ nguyên thứ tự và nhãn RND-C1…C54 của IT; sau đó RND-C-msg (message tiếng Việt theo dòng).
{
  const fullRnd = (n, extra = {}) => validLine(n, extra);
  const keepRnd = skip;
  const line1 = (patch) => ({ lineItems: [{ ...fullRnd(1), ...patch }, keepRnd(2)] });
  const plate = (patch) => line1({ printPlates: [{ plateNo: 1, colorSystem: "PMS 186C", trame: "60", anilox: "800", ...patch }] });

  const RND_C = [
    ["thiếu Chi phí bản in", line1({ printingPlateCost: undefined })],
    ["Chi phí bản in null", line1({ printingPlateCost: null })],
    ["Chi phí bản in chuỗi rỗng", line1({ printingPlateCost: "  " })],
    ["Chi phí bản in âm", line1({ printingPlateCost: -1 })],
    ["Chi phí bản in không phải số", line1({ printingPlateCost: "abc" })],
    ["Chi phí bản in boolean", line1({ printingPlateCost: true })],
    ["Chi phí bản in ≥ 1e16", line1({ printingPlateCost: 1e16 })],
    ["thiếu Chi phí khuôn bế", line1({ dieCost: undefined })],
    ["Chi phí khuôn bế âm", line1({ dieCost: -0.01 })],
    ["Chi phí khuôn bế không phải số", line1({ dieCost: "1.000.000" })],
    ["thiếu Phương án sản xuất", line1({ productionPlan: undefined })],
    ["Phương án sản xuất toàn khoảng trắng", line1({ productionPlan: " \n\t " })],
    ["Phương án sản xuất kiểu object", line1({ productionPlan: { a: 1 } })],
    ["chữ chứa ký tự NUL", line1({ rndNote: "a\u0000b" })],
    ["số thùng/lớp 9", line1({ palletCartonsPerLayer: 9 })],
    ["số thùng/lớp 17", line1({ palletCartonsPerLayer: 17 })],
    ["số thùng/lớp null", line1({ palletCartonsPerLayer: null })],
    ["số thùng/lớp không nguyên (12.5)", line1({ palletCartonsPerLayer: 12.5 })],
    ["số lớp 3", line1({ palletLayers: 3 })],
    ["số lớp 8", line1({ palletLayers: 8 })],
    ["số lớp null", line1({ palletLayers: null })],
    ["vòng màng −1", line1({ palletWrapRounds: -1 })],
    ["vòng màng 11", line1({ palletWrapRounds: 11 })],
    ["vòng màng chữ", line1({ palletWrapRounds: "hai" })],
    ["Anilox có chữ", plate({ anilox: "12a" })],
    ["Anilox 5 chữ số", plate({ anilox: "12345" })],
    ["Anilox số âm", plate({ anilox: "-1" })],
    ["Trame 45", plate({ trame: "45" })],
    ["Trame 52", plate({ trame: "52" })],
    ["Trame 105", plate({ trame: "105" })],
    ["hơn 7 bảng in", line1({ printPlates: [...Array.from({ length: 7 }, (_, i) => ({ plateNo: i + 1 })), { plateNo: 1 }] })],
    ["plateNo 0", plate({ plateNo: 0 })],
    ["plateNo 8", plate({ plateNo: 8 })],
    ["plateNo chuỗi", plate({ plateNo: "1" })],
    ["plateNo trùng", line1({ printPlates: [{ plateNo: 2 }, { plateNo: 2 }] })],
    ["printPlates không phải mảng", line1({ printPlates: { plateNo: 1 } })],
    ["bảng in kiểu chuỗi", line1({ printPlates: ["P1"] })],
    ["thiếu dòng 2", { lineItems: [fullRnd(1)] }],
    ["thừa dòng không tồn tại (99)", { lineItems: [fullRnd(1), keepRnd(2), keepRnd(99)] }],
    ["trùng lineNumber", { lineItems: [fullRnd(1), keepRnd(1), keepRnd(2)] }],
    ['lineNumber chuỗi "1"', { lineItems: [{ ...fullRnd(1), lineNumber: "1" }, keepRnd(2)] }],
    ["lineNumber 0", { lineItems: [keepRnd(0), keepRnd(1), keepRnd(2)] }],
    ["lineNumber không nguyên (1.5)", { lineItems: [{ ...keepRnd(1), lineNumber: 1.5 }, keepRnd(2)] }],
    ["thiếu lineItems", {}],
    ["lineItems không phải mảng", { lineItems: { lineNumber: 1 } }],
    ["lineItems rỗng", { lineItems: [] }],
    ["phần tử lineItems là null", { lineItems: [null, keepRnd(2)] }],
    ["includesRndDetail không phải boolean", { lineItems: [{ ...fullRnd(1), includesRndDetail: "yes" }, keepRnd(2)] }],
    ["atomic: dòng 1 hợp lệ, dòng 2 sai → không ghi dòng nào", { lineItems: [fullRnd(1), { ...fullRnd(2), productionPlan: "" }] }],
  ];

  RND_C.forEach(([label, body], i) => {
    test(`RND-C${i + 1} ${label} → 400 VALIDATION_ERROR, không ghi`, async () => {
      const res = await handler({ ...eventFor("R&D", body), routeKey: "PUT /quotations/{code}/rnd" });
      assert.equal(res.statusCode, 400, res.body);
      assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
      assert.equal(txns.length, 0);
    });
  });

  test("RND-C-msg luật R&D trả message tiếng Việt theo dòng", async () => {
    const msg = async (body) => JSON.parse((await putRnd(eventFor("R&D", body))).body).error.message;
    assert.equal(await msg(line1({ printingPlateCost: null })), "Dòng 1 — Nhập Chi phí bản in (số ≥ 0)");
    assert.equal(await msg(line1({ dieCost: null })), "Dòng 1 — Nhập Chi phí khuôn bế (số ≥ 0)");
    assert.equal(await msg(line1({ productionPlan: "" })), "Dòng 1 — Nhập Phương án sản xuất");
    assert.equal(await msg(line1({ palletCartonsPerLayer: 9 })), "Dòng 1 — Chọn số thùng/lớp pallet (10–16)");
    assert.equal(await msg(line1({ palletLayers: 8 })), "Dòng 1 — Chọn số lớp pallet (4–7)");
    assert.equal(await msg(line1({ palletWrapRounds: 11 })), "Dòng 1 — Số vòng màng phim không hợp lệ (0–10)");
    assert.equal(await msg(plate({ anilox: "12a" })), "Dòng 1 — Bảng in P1: Anilox chỉ gồm chữ số, tối đa 4 ký tự");
    assert.equal(await msg(plate({ trame: "45" })), "Dòng 1 — Bảng in P1: Trame phải là 50, 55, …, 100");
    assert.equal(txns.length, 0);
  });
}
