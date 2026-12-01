const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mapLineItemAggregateFromDb,
  lineInsertBindParams,
  lineInsertWithChildCteSql,
} = require("../src/services/lineItemBm02");

test("mapLineItemAggregateFromDb: nests sales BM02 fields, no flat fluteType at root", () => {
  const row = {
    quotation_code: "QUO-251122-001",
    line_number: 1,
    item_name: "Test carton",
    flute_type: "BC",
    quantity: 500,
    paper_structure_note: "3 lớp giấy",
    box_category: "Thùng nắp đối khẩu",
    unit_price: "12.5",
    line_remark: "exec note",
  };
  const agg = mapLineItemAggregateFromDb(row);
  assert.equal(agg.lineNumber, 1);
  assert.equal(agg.salesData.productSpec.fluteType, "BC");
  assert.equal(agg.salesData.technicalSpec.paperStructureNote, "3 lớp giấy");
  assert.equal(agg.salesData.productSpec.boxCategory, "Thùng nắp đối khẩu");
  assert.equal(agg.executionData.unitPrice, 12.5);
  assert.equal(agg.executionData.lineRemark, "exec note");
  assert.equal(agg.qaData, null);
  assert.equal(agg.rndData, null);
  assert.equal(agg.approvalData, null);
  assert.equal(agg.fluteType, undefined);
});

test("lineInsertBindParams: bind count matches insert CTE placeholders", () => {
  const line = {
    lineNumber: 1,
    itemName: "A",
    fluteType: "BC",
    quantity: 10,
    lengthMm: 1,
    widthMm: 1,
    heightMm: 1,
    moistureResistance: null,
    laminationKind: null,
  };
  const binds = lineInsertBindParams(line);
  const maxPlaceholder = Math.max(
    ...[...lineInsertWithChildCteSql().matchAll(/\$(\d+)/g)].map((m) => Number(m[1]))
  );
  assert.equal(1 + binds.length, maxPlaceholder);
});
