const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const { parseDraftSave } = require("../src/services/validation");
const { validateLineItemsForSubmit } = require("../src/services/lineItems");
const { LINE_HEADER_COLUMNS, LINE_SALES_COLUMNS, lineHeaderInsertParams, lineSalesUpsertParams } = require("../src/services/lineItemBm02");

// SS-E (chuyển từ IT it/tests/sale-submit/e-validation.spec.ts): validation khi submit.
// Mỗi case đi đúng đường của IT: body Lưu nháp (camelCase) → parseDraftSave (Lưu nháp không chặn rule giá trị)
// → cột DB (lineHeaderInsertParams + lineSalesUpsertParams) → validateLineItemsForSubmit → 400 VALIDATION_ERROR.
// Không có luật nào ở đây cần DB thật, trừ trigger flute-layer ở DB (giữ ở IT, xem SS-E flute-layer).

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";
const BLANK = null;

/** Giống SUBMITTABLE_LINE ở it/lib/data.ts. */
const SUBMITTABLE_LINE = {
  lineNumber: 1,
  itemName: "SIT báo giá",
  quantity: 1000,
  quantityUnit: "/đơn hàng",
  innerLengthMm: 300,
  innerWidthMm: 200,
  innerHeightMm: 150,
  outerLengthMm: 320,
  outerWidthMm: 220,
  outerHeightMm: 170,
  productionVolume: 5000,
  productionVolumeUnit: "/tháng",
  layerCount: 3,
  fluteType: "B",
  boxCategory: "Thùng",
  boxStyle: "Thùng A1",
  paperStructure1: "Mặt Kraft 150 gsm",
  paperStructure2: "Sóng B 115 gsm",
  paperStructure3: "Lót Test 135 gsm",
  burstWithDriverNote: "10",
  compressionStrengthNote: "5",
  productWeightG: 250,
  printColorCount: 0,
  moistureResistance: "Không chống thấm",
  laminationKind: "Không cán màng",
  outerCoating: "Không",
  outerCoatingSpec: "Không",
  unitsPerBundle: 50,
  deliveryLocation: "Kho khách hàng",
};

const submittableLine = (lineNumber, overrides = {}) => ({ ...SUBMITTABLE_LINE, lineNumber, ...overrides });

/** Body nháp → các dòng như DB lưu (snake_case), qua parse + bind param thật. */
function rowsFromDraft(lineItems) {
  const parsed = parseDraftSave({ customerId: C, contactId: K, lineItems });
  return parsed.lineItems.map(({ lineNumber, header, sales }) => {
    const line = { lineNumber, ...header, ...sales };
    const headerParams = lineHeaderInsertParams("QUO-260101-001-001", line).slice(2);
    const salesParams = lineSalesUpsertParams("QUO-260101-001-001", line).slice(2);
    const row = { line_number: lineNumber };
    LINE_HEADER_COLUMNS.forEach(([, col], i) => (row[col] = headerParams[i]));
    LINE_SALES_COLUMNS.forEach(([, col], i) => (row[col] = salesParams[i]));
    return row;
  });
}

const submitErr = (lineItems) => validateLineItemsForSubmit(rowsFromDraft(lineItems));
const errorOf = (res) => JSON.parse(res.body).error;

/** [id, lý do, patch cho dòng 1, regex message]. */
const CASES = [
  ["itemName", "thiếu tên SP (LIN-02)", { itemName: BLANK }, /itemName/],
  ["fluteType", "thiếu sóng (LIN-03)", { fluteType: BLANK }, /fluteType/],
  ["layerCount", "thiếu số lớp (LIN-10)", { layerCount: BLANK }, /layerCount/],
  ["flute-layer", "sóng BT không khớp 3 lớp", { layerCount: 3, fluteType: "BT" }, /fluteType must be one of/],
  ["quantity", "thiếu số lượng (LIN-08)", { quantity: BLANK }, /quantity/],
  ["quantity-zero", "số lượng 0", { quantity: 0 }, /quantity/],
  ["outer-none", "không có phủ bì", { outerLengthMm: BLANK, outerWidthMm: BLANK, outerHeightMm: BLANK }, /Outer dimensions require/],
  ["outer-one", "phủ bì chỉ có 1 chiều", { outerWidthMm: BLANK, outerHeightMm: BLANK }, /Outer dimensions require/],
  ["volume", "thiếu sản lượng và đơn vị sản lượng", { productionVolume: BLANK, productionVolumeUnit: BLANK }, /productionVolume/],
  ["volume-zero", "sản lượng 0", { productionVolume: 0 }, /productionVolume/],
  ["unitsPerBundle", "thiếu số thùng/bó", { unitsPerBundle: BLANK }, /unitsPerBundle/],
  ["bundlesPerPallet", "chất pallet nhưng thiếu số bó/pallet", { palletStackStrapped: true, bundlesPerPallet: BLANK }, /bundlesPerPallet/],
  ["outerCoatingSpec", "có lớp phủ ngoài nhưng thiếu TC lớp phủ ngoài", { outerCoatingSpec: BLANK }, /outerCoatingSpec/],
  ["boxCategory", "thiếu loại thùng", { boxCategory: BLANK }, /boxCategory/],
  ["boxStyle", "thiếu kiểu dáng thùng", { boxStyle: BLANK }, /boxStyle/],
  ["paper", "thiếu kết cấu giấy lớp 2", { paperStructure2: BLANK }, /paperStructure2 is required/],
  ["weight", "thiếu trọng lượng", { productWeightG: BLANK }, /productWeightG/],
  ["weight-zero", "trọng lượng 0", { productWeightG: 0 }, /productWeightG/],
  ["burst-blank", "thiếu độ bục", { burstWithDriverNote: BLANK }, /burstWithDriverNote/],
  ["burst-text", "độ bục không phải số", { burstWithDriverNote: "abc" }, /burstWithDriverNote/],
  ["compression-blank", "thiếu độ nén", { compressionStrengthNote: BLANK }, /compressionStrengthNote/],
  ["compression-text", "độ nén không phải số", { compressionStrengthNote: "xyz" }, /compressionStrengthNote/],
  ["colors-no-band", "có màu in nhưng thiếu band phủ mực", { printColorCount: 3, inkCoverageBand: BLANK }, /inkCoverageBand/],
  [
    "moisture-no-tc",
    "có chống thấm nhưng thiếu TC",
    { moistureResistance: "Chống thấm mặt ngoài", moistureResistanceTc: BLANK },
    /moistureResistanceTc/,
  ],
  [
    "lamination-no-spec",
    "có cán màng nhưng thiếu spec",
    { laminationKind: "Cán màng mặt ngoài", laminationSpec: BLANK },
    /laminationSpec/,
  ],
  ["outer-length-equal", "phủ bì D = R (D phải lớn hơn R)", { outerLengthMm: 220, outerWidthMm: 220 }, /Outer length must be greater/],
  ["outer-length-less", "phủ bì D < R", { outerLengthMm: 200, outerWidthMm: 220 }, /Outer length must be greater/],
  ["inner-length-equal", "lọt lòng D = R", { innerLengthMm: 200, innerWidthMm: 200 }, /Inner length must be greater/],
  ["inner-length-less", "lọt lòng D < R", { innerLengthMm: 150, innerWidthMm: 200 }, /Inner length must be greater/],
  ["delivery", "thiếu địa điểm giao (LIN-14)", { deliveryLocation: BLANK }, /deliveryLocation/],
  [
    "pallet-both",
    "chất pallet cột đai và không cột đai cùng true",
    { palletStackStrapped: true, bundlesPerPallet: 10, palletStackUnstrapped: true },
    /strapped and unstrapped cannot both be true/,
  ],
  ["colors-range", "số màu 8 (ngoài 0–7)", { printColorCount: 8 }, /printColorCount/],
];

for (const [id, why, patch, message] of CASES) {
  test(`SS-E ${id}: ${why} → nháp lưu được, submit 400 VALIDATION_ERROR`, () => {
    // Lưu nháp không chặn rule giá trị nào (parseDraftSave không ném).
    const err = submitErr([submittableLine(1, patch)]);
    assert.ok(err, "submit phải bị chặn");
    assert.equal(err.statusCode, 400);
    assert.equal(errorOf(err).code, "VALIDATION_ERROR");
    assert.match(errorOf(err).message, message);
  });
}

test("SS-E second-line: dòng 2 thiếu tên SP (dòng 1 hợp lệ) → 400", () => {
  const err = submitErr([submittableLine(1), submittableLine(2, { itemName: BLANK })]);
  assert.equal(err.statusCode, 400);
  assert.equal(errorOf(err).code, "VALIDATION_ERROR");
  assert.match(errorOf(err).message, /itemName/);
});

test("SS-E zero-lines: nháp không có dòng nào lưu được, submit → 400", () => {
  assert.deepEqual(parseDraftSave({ customerId: C, contactId: K, lineItems: [] }).lineItems, []);
  const err = validateLineItemsForSubmit([]);
  assert.equal(err.statusCode, 400);
  assert.match(errorOf(err).message, /At least one line item/);
});

test("SS-E multi-invalid: nháp sai nhiều rule (SL 0, 8 màu, tên 600 ký tự, pallet hai cờ, phủ bì 1 chiều) → lưu giữ nguyên giá trị, submit 400", () => {
  const name = `E-multi ${"z".repeat(600)}`;
  const patch = {
    itemName: name,
    quantity: 0,
    printColorCount: 8,
    palletStackStrapped: true,
    palletStackUnstrapped: true,
    outerWidthMm: BLANK,
    outerHeightMm: BLANK,
  };
  const saved = parseDraftSave({ customerId: C, contactId: K, lineItems: [submittableLine(1, patch)] }).lineItems[0];
  assert.equal(saved.header.itemName, name);
  assert.equal(saved.header.quantity, 0);
  assert.equal(saved.sales.printColorCount, 8);
  assert.equal(saved.sales.palletStackStrapped, true);
  assert.equal(saved.sales.palletStackUnstrapped, true);
  const err = submitErr([submittableLine(1, patch)]);
  assert.equal(err.statusCode, 400);
  assert.equal(errorOf(err).code, "VALIDATION_ERROR");
});

test("SS-E baseline: dòng hợp lệ (không thiếu gì) qua validator submit", () => {
  assert.equal(submitErr([submittableLine(1)]), null);
});

// Chống thấm / cán màng để trống nghĩa là «Không chống thấm» / «Không cán màng»: lúc ghi DB tự điền, submit không đòi TC/spec.
test("SS-E moisture-lamination-blank: chống thấm và cán màng để trống (= «Không») gửi được", () => {
  const rows = rowsFromDraft([
    submittableLine(1, { moistureResistance: BLANK, moistureResistanceTc: BLANK, laminationKind: BLANK, laminationSpec: BLANK }),
  ]);
  assert.equal(rows[0].moisture_resistance, "Không chống thấm");
  assert.equal(rows[0].lamination_kind, "Không cán màng");
  assert.equal(validateLineItemsForSubmit(rows), null);
});

// 0 màu in thì band phủ mực không có nghĩa: parseDraftSave bỏ band, submit không chặn.
test("SS-E band-no-color: 0 màu in nhưng có band phủ mực → band bị bỏ qua, gửi được", () => {
  const rows = rowsFromDraft([submittableLine(1, { printColorCount: 0, inkCoverageBand: "le_30" })]);
  assert.equal(rows[0].ink_coverage_band, null);
  assert.equal(validateLineItemsForSubmit(rows), null);
});

// Lọt lòng không bắt buộc ở cả lưu nháp lẫn submit (QUO-02).
test("SS-E inner-partial: lọt lòng thiếu 1 chiều vẫn lưu nháp và gửi được", () => {
  assert.equal(submitErr([submittableLine(1, { innerHeightMm: BLANK })]), null);
});

// Lớp phủ ngoài không bắt buộc: để trống cả phủ ngoài lẫn TC vẫn gửi được; có phủ ngoài thì TC bắt buộc (case outerCoatingSpec ở CASES).
test("SS-E outer-coating-optional: không có lớp phủ ngoài (và không TC) vẫn gửi được", () => {
  assert.equal(submitErr([submittableLine(1, { outerCoating: BLANK, outerCoatingSpec: BLANK })]), null);
});

// Ràng buộc D > R (phủ bì và lọt lòng): chỉ xét khi cả D và R cùng có giá trị; D > R hợp lệ thì qua.
test("SS-E dim-length-greater-width: D > R hợp lệ; thiếu D hoặc R thì rule này không chặn", () => {
  assert.equal(submitErr([submittableLine(1, { innerLengthMm: 201, innerWidthMm: 200 })]), null);
  assert.equal(submitErr([submittableLine(1, { innerLengthMm: BLANK, innerWidthMm: 200 })]), null);
  assert.equal(submitErr([submittableLine(1, { innerLengthMm: 100, innerWidthMm: BLANK })]), null);
  // Phủ bì thiếu R nhưng còn D và C (≥ 2 chiều): không có cặp D/R để so.
  assert.equal(submitErr([submittableLine(1, { outerWidthMm: BLANK })]), null);
});
