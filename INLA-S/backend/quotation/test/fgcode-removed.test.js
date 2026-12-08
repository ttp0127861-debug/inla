require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  LINE_HEADER_COLUMNS,
  LINE_ITEMS_FLAT_SELECT,
  mapLineItemAggregateFromDb,
  mapLineItemFromDb,
} = require("../src/services/lineItemBm02");
const { parseDraftSave } = require("../src/services/validation");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";

test("FGCODE (062): không còn cột header code / field fgCode khi ghi dòng", () => {
  assert.equal(LINE_HEADER_COLUMNS.some(([field, column]) => field === "fgCode" || column === "code"), false);
});

test("FGCODE (062): SELECT dòng không đọc li.code; GET không trả fgCode (phẳng và lồng)", () => {
  assert.doesNotMatch(LINE_ITEMS_FLAT_SELECT, /li\.code\b|fg_code/);
  const row = { quotation_code: "QUO-1", line_number: 1, item_name: "A", flute_type: "B", code: "FG-1", fg_code: "FG-1" };
  assert.equal("fgCode" in mapLineItemFromDb(row), false);
  assert.equal("fgCode" in mapLineItemAggregateFromDb(row).salesData.productSpec, false);
});

test("FGCODE (062): lưu nháp gửi kèm fgCode thì bỏ qua, không lỗi", () => {
  const data = parseDraftSave({
    customerId: C,
    contactId: K,
    lineItems: [{ lineNumber: 1, itemName: "A", fgCode: "FG-1", includesSalesDetail: false }],
  });
  assert.doesNotMatch(JSON.stringify(data), /fgCode|FG-1/);
});
