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

test("header fields", () => {
  const r = parseDraftSave(base([], { salesNote: "", deliveryLocation: " HN " }));
  assert.equal(r.header.salesNote, null);
  assert.equal(r.header.deliveryLocation, "HN");
  assert.equal(r.header.printingDescription, undefined);
  bad(base([], { desiredDeliveryTime: "x".repeat(201) }), "desiredDeliveryTime");
});

test("lineNumber errors", () => {
  bad(base([{ lineNumber: 1 }, { lineNumber: 1 }]), "lineItems[1].lineNumber");
  bad(base([{ lineNumber: 0 }]), "lineItems[0].lineNumber");
  bad(base([{ lineNumber: "abc" }]), "lineItems[0].lineNumber");
  bad(base([{}]), "lineItems[0].lineNumber");
});

test("format errors", () => {
  for (const [f, v] of [
    ["quantity", "abc"],
    ["quantity", 0],
    ["printColorCount", 8],
    ["inkCoverageBand", "x"],
    ["moistureResistance", "x"],
    ["outerLengthMm", -1],
    ["quantityUnit", "/ngày"],
  ]) {
    bad(line({ [f]: v }), `lineItems[0].${f}`);
  }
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
