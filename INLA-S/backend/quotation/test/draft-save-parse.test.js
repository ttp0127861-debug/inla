const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDraftSave, isValidStorageFileName } = require("../src/services/validation");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";
const base = (lines = [{ lineNumber: 1 }], extra = {}) => ({ customerId: C, contactId: K, lineItems: lines, ...extra });
const bad = (body, field) =>
  assert.throws(() => parseDraftSave(body), (e) => e.name === "ValidationError" && (!field || e.message === `Invalid ${field}.`));
const line = (o) => base([{ lineNumber: 1, ...o }]);

test("line with only lineNumber is valid", () => {
  const r = parseDraftSave(base());
  const l = r.lineItems[0];
  assert.equal(l.includesSalesDetail, true);
  for (const v of Object.values(l.header)) assert.equal(v, null);
  assert.equal(l.sales.palletStackStrapped, false);
  assert.equal(l.sales.itemName, undefined);
  assert.equal(l.sales.unitsPerBundle, null);
  assert.equal(l.attachments, undefined);
});

test("missing ids / lineItems", () => {
  bad({ contactId: K, lineItems: [] }, "customerId");
  bad({ customerId: C, lineItems: [] }, "contactId");
  bad({ customerId: C, contactId: K }, "lineItems");
  bad({ customerId: C, contactId: K, lineItems: {} }, "lineItems");
  assert.deepEqual(parseDraftSave(base([])).lineItems, []);
});

test("field header chu kỳ đã bỏ (migration 049): bị bỏ qua, không lỗi, không vào kết quả", () => {
  const old = {
    salesNote: { x: 1 },
    printingDescription: "in",
    deliveryLocation: " HN ",
    desiredDeliveryTime: 5,
    additionalRequirements: "y".repeat(5000),
  };
  const r = parseDraftSave(base([], old));
  assert.deepEqual(Object.keys(r).sort(), ["clientRequestId", "contactId", "customerId", "lineItems"]);
});

test("lineNumber errors", () => {
  bad(base([{ lineNumber: 1 }, { lineNumber: 1 }]), "lineItems[1].lineNumber");
  bad(base([{ lineNumber: 0 }]), "lineItems[0].lineNumber");
  bad(base([{ lineNumber: "abc" }]), "lineItems[0].lineNumber");
  bad(base([{}]), "lineItems[0].lineNumber");
});

// Rule product owner 2026-12-05: không rule dữ liệu nào chặn Lưu nháp (trừ khách + liên hệ).
test("Lưu nháp lưu nguyên giá trị sai rule nghiệp vụ (SL 0, số màu 8, tên 600 ký tự, cặp cờ, …)", () => {
  const l = parseDraftSave(
    line({
      quantity: 0,
      layerCount: 4,
      fluteType: "ZZ",
      printColorCount: 8,
      itemName: "x".repeat(600),
      outerLengthMm: -1,
      innerHeightMm: 0,
      productWeightG: -3,
      unitsPerBundle: 0,
      bundlesPerPallet: 0,
      productionVolume: 10,
      quantityUnit: "/ngày",
      moistureResistance: "tùy",
      moistureResistanceTc: -1,
      laminationKind: "tùy",
      laminationSpec: "y".repeat(600),
      burstWithDriverNote: "không rõ",
      salesLineNote: "a".repeat(5000),
      palletStackStrapped: true,
      palletStackUnstrapped: true,
      shrinkWrap: true,
      noShrinkWrap: true,
    })
  ).lineItems[0];
  assert.equal(l.header.quantity, 0);
  assert.equal(l.header.layerCount, 4);
  assert.equal(l.header.fluteType, "ZZ");
  assert.equal(l.header.itemName.length, 600);
  assert.equal(l.header.outerLengthMm, -1);
  assert.equal(l.header.innerHeightMm, 0);
  assert.equal(l.header.productionVolume, 10);
  assert.equal(l.header.productionVolumeUnit, null);
  assert.equal(l.header.quantityUnit, "/ngày");
  assert.equal(l.sales.printColorCount, 8);
  assert.equal(l.sales.productWeightG, -3);
  assert.equal(l.sales.unitsPerBundle, 0);
  assert.equal(l.sales.bundlesPerPallet, 0);
  assert.equal(l.sales.moistureResistance, "tùy");
  assert.equal(l.sales.moistureResistanceTc, -1);
  assert.equal(l.sales.laminationKind, "tùy");
  assert.equal(l.sales.laminationSpec.length, 600);
  assert.equal(l.sales.salesLineNote.length, 5000);
  assert.equal(l.sales.palletStackStrapped, true);
  assert.equal(l.sales.palletStackUnstrapped, true);
  assert.equal(l.sales.shrinkWrap, true);
  assert.equal(l.sales.noShrinkWrap, true);
});

test("Lưu nháp: chuỗi số được nhận cho cột số; khoảng trắng = trống", () => {
  const l = parseDraftSave(line({ quantity: " 12 ", outerLengthMm: "10.5", itemName: "   " })).lineItems[0];
  assert.equal(l.header.quantity, 12);
  assert.equal(l.header.outerLengthMm, 10.5);
  assert.equal(l.header.itemName, null);
});

test("Lưu nháp: sai KIỂU cột vẫn 400 (giới hạn hợp đồng, không phải rule dữ liệu)", () => {
  for (const [f, v] of [
    ["quantity", "abc"],
    ["quantity", 1.5],
    ["printColorCount", "2 màu"],
    ["outerLengthMm", "dài"],
    ["moistureResistanceTc", {}],
    ["itemName", { a: 1 }],
    ["itemName", "a\u0000b"],
    ["boxStyle", true],
    ["palletStackStrapped", "có"],
    ["inkCoverageBand", "x"],
  ]) {
    bad(line({ [f]: v }), `lineItems[0].${f}`);
  }
});

test("Lưu nháp: giữ giới hạn hợp đồng (UUID, ≤ 200 dòng, body object)", () => {
  bad({ customerId: "x", contactId: K, lineItems: [] }, "customerId");
  bad(base(Array.from({ length: 201 }, (_, i) => ({ lineNumber: i + 1 }))), "lineItems");
  assert.equal(parseDraftSave(base(Array.from({ length: 200 }, (_, i) => ({ lineNumber: i + 1 })))).lineItems.length, 200);
  bad([], "body");
});

test("lenient values", () => {
  const r = parseDraftSave(line({ outerLengthMm: 100, burstWithDriverNote: "không rõ" }));
  assert.equal(r.lineItems[0].header.outerLengthMm, 100);
  assert.equal(r.lineItems[0].sales.burstWithDriverNote, "không rõ");
});

test("includesSalesDetail false skips sales", () => {
  const r = parseDraftSave(line({ includesSalesDetail: false, printColorCount: 99 }));
  assert.equal(r.lineItems[0].sales, undefined);
  bad(line({ includesSalesDetail: "no" }), "lineItems[0].includesSalesDetail");
});

test("normalization", () => {
  const r = parseDraftSave(
    line({ moistureResistance: "Không chống thấm", moistureResistanceTc: 5, laminationKind: "Không cán màng", laminationSpec: "x", printColorCount: 0, inkCoverageBand: "le_30" })
  ).lineItems[0].sales;
  assert.equal(r.moistureResistanceTc, null);
  assert.equal(r.laminationSpec, null);
  assert.equal(r.inkCoverageBand, null);
});

test("attachments", () => {
  const f = (n) => ({ fileName: `a${n}.png`, mimeType: "image/png", size: 10 });
  const ok = [f(1), f(2)];
  assert.deepEqual(parseDraftSave(line({ attachments: ok })).lineItems[0].attachments, ok);
  bad(line({ attachments: [1, 2, 3, 4, 5, 6].map(f) }), "lineItems[0].attachments");
  bad(line({ attachments: [f(1), f(1)] }), "lineItems[0].attachments");
  for (const fileName of ["a b.png", "a?.png", ".a.png", `${"a".repeat(117)}.png`, "a.PNG"]) {
    bad(line({ attachments: [{ fileName, mimeType: "image/png", size: 1 }] }), "lineItems[0].attachments");
  }
  const sized = (fileName, mimeType, size) => line({ attachments: [{ fileName, mimeType, size }] });
  const MB = 1024 * 1024;
  assert.equal(parseDraftSave(sized("a.jpg", "image/jpeg", 50 * MB)).lineItems[0].attachments.length, 1);
  assert.equal(parseDraftSave(sized("a.pdf", "application/pdf", 50 * MB)).lineItems[0].attachments.length, 1);
  bad(sized("a.jpg", "image/jpeg", 50 * MB + 1));
  bad(sized("a.mp4", "video/mp4", 50 * MB + 1));
});

test("legacy fields ignored", () => {
  const r = parseDraftSave(line({ itemCode: "x", paperStructureNote: "y" }));
  assert.equal(r.lineItems[0].header.itemCode, undefined);
});

test("isValidStorageFileName", () => {
  assert.equal(isValidStorageFileName("ảnh-1.png"), true);
  assert.equal(isValidStorageFileName("a--b.png"), false);
  assert.equal(isValidStorageFileName("noext"), false);
  assert.equal(isValidStorageFileName("a".repeat(116) + ".png"), true);
});

// H3 (chuyển từ IT it/tests/draft/h-api-abnormal.spec.ts): body Lưu nháp sai → parseDraftSave ném ValidationError
// (handler trả 400 VALIDATION_ERROR trước khi chạm DB, nên không tạo nháp).
{
  const att = (fileName, mimeType, size) => ({ fileName, mimeType, size });
  const MB = 1024 * 1024;
  const withAtt = (attachments) => line({ attachments });
  const H3 = [
    ["body là mảng", []],
    ["body chuỗi", "x"],
    ["thiếu customerId", { ...base(), customerId: undefined }],
    ["customerId không phải uuid", { ...base(), customerId: "abc" }],
    ["thiếu contactId", { ...base(), contactId: undefined }],
    ["contactId không phải uuid", { ...base(), contactId: "123" }],
    ["thiếu lineItems", { ...base(), lineItems: undefined }],
    ["lineItems không phải mảng", { ...base(), lineItems: {} }],
    ["quá 200 dòng", base(Array.from({ length: 201 }, (_, i) => ({ lineNumber: i + 1 })))],
    ["dòng không phải object", base(["x"])],
    ["lineNumber = 0", base([{ lineNumber: 0 }])],
    ["lineNumber âm", base([{ lineNumber: -1 }])],
    ["lineNumber chữ", base([{ lineNumber: "abc" }])],
    ["lineNumber trùng", base([{ lineNumber: 1 }, { lineNumber: 1 }])],
    ["includesSalesDetail không phải boolean", line({ includesSalesDetail: "yes" })],
    ["attachments không phải mảng", withAtt({})],
    ["6 file một dòng", withAtt([1, 2, 3, 4, 5, 6].map((n) => att(`h${n}.png`, "image/png", 10)))],
    ["trùng tên file", withAtt([att("a.png", "image/png", 10), att("a.png", "image/png", 10)])],
    ["size = 0", withAtt([att("a.png", "image/png", 0)])],
    ["size không nguyên", withAtt([att("a.png", "image/png", 1.5)])],
    ["size 50 MB + 1 byte", withAtt([att("a.mp4", "video/mp4", 50 * MB + 1)])],
    ["đuôi .gif", withAtt([att("a.gif", "image/gif", 10)])],
    ["đuôi .exe", withAtt([att("a.exe", "application/octet-stream", 10)])],
    ["đuôi và mime lệch (.png + pdf)", withAtt([att("a.png", "application/pdf", 10)])],
    ["thiếu mimeType", withAtt([{ fileName: "a.png", size: 10 }])],
    ["tên file có /", withAtt([att("x/a.png", "image/png", 10)])],
    ["tên file có ..", withAtt([att("../a.png", "image/png", 10)])],
    ["tên file rỗng", withAtt([att("", "image/png", 10)])],
    ["tên file có dấu cách (chưa chuẩn hóa)", withAtt([att("a b.png", "image/png", 10)])],
    ["tên file có --", withAtt([att("a--b.png", "image/png", 10)])],
    ["tên file bắt đầu bằng .", withAtt([att(".png", "image/png", 10)])],
    ["tên file dài hơn 120 ký tự", withAtt([att(`${"a".repeat(117)}.png`, "image/png", 10)])],
  ];
  H3.forEach(([label, body]) => {
    test(`H3 ${label} → ValidationError (400, không tạo nháp)`, () => {
      assert.throws(() => parseDraftSave(body), (e) => e.name === "ValidationError");
    });
  });
}

// H5 (chuyển từ IT): mã báo giá sai định dạng → 400 (handler dùng parseQuotationCodeParam cho GET/PUT/DELETE).
test("H5 mã báo giá sai định dạng → ValidationError; mã đúng định dạng nhận", () => {
  const { parseQuotationCodeParam } = require("../src/services/validation");
  for (const code of ["abc", "QUO-1", "BG-2024-0001", "QUO-260101-001-1"]) {
    assert.throws(() => parseQuotationCodeParam(code), (e) => e.name === "ValidationError", code);
  }
  assert.equal(parseQuotationCodeParam("QUO-260101-001-01"), "QUO-260101-001-01");
  assert.equal(parseQuotationCodeParam("QUO-000101-000-99"), "QUO-000101-000-99");
});
