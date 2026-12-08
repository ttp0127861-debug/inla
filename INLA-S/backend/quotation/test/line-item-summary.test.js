const test = require("node:test");
const assert = require("node:assert/strict");
const { mapLineItemSummaryRow, mapQuotation } = require("../src/services/mappers");

test("mapLineItemSummaryRow: no id, no FGCODE (dropped in 062)", () => {
  const mapped = mapLineItemSummaryRow({
    line_number: 2,
    item_name: "Thùng A",
    quantity: 500,
    flute_type: "BC",
    inner_length_mm: "100.00",
    inner_width_mm: null,
    inner_height_mm: "50.5",
    outer_length_mm: null,
    outer_width_mm: null,
    outer_height_mm: null,
    layer_count: 3,
    quantity_unit: "/tháng",
    production_volume: 1200,
    production_volume_unit: "/năm",
    printing_plate_cost: "1500000.00",
    die_cost: null,
  });
  assert.equal(mapped.lineNumber, 2);
  assert.equal(mapped.printingPlateCost, 1500000);
  assert.equal(mapped.dieCost, null);
  assert.equal("fgCode" in mapped, false);
  assert.equal(mapped.itemName, "Thùng A");
  assert.equal(mapped.quantity, 500);
  assert.equal(mapped.fluteType, "BC");
  assert.equal(mapped.innerLengthMm, 100);
  assert.equal(mapped.innerWidthMm, null);
  assert.equal(mapped.innerHeightMm, 50.5);
  assert.equal(mapped.layerCount, 3);
  assert.equal(mapped.quantityUnit, "/tháng");
  assert.equal(mapped.productionVolume, 1200);
  assert.equal(mapped.productionVolumeUnit, "/năm");
  assert.equal(mapped.id, undefined);
  assert.equal(mapped.code, undefined);
});

test("mapQuotation: denormalized header columns only (no cycle join fields)", () => {
  const q = mapQuotation({
    quotation_code: "QUO-251122-001",
    sales_owner_username: "sales1",
    customer_code: "KH-01",
    customer_name: "Acme",
    contact_full_name: "Nguyen Van A",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "00000000-0000-4000-8000-000000000001",
    created_at: "2025-01-01T00:00:00.000Z",
  });
  assert.equal(q.code, "QUO-251122-001");
  assert.equal(q.customerName, "Acme");
  assert.equal(q.customerCode, "KH-01");
  assert.equal(q.contactFullName, "Nguyen Van A");
  assert.equal(q.currentCycleNumber, undefined);
  assert.equal(q.finalQuotationValue, undefined);
});
test("landing summary: Loại thùng / Kiểu dáng thùng từ quotation_line_items_sales (tab Kỹ thuật)", () => {
  const { LINE_ITEMS_SUMMARY_SQL } = require("../src/services/quotationLanding");
  assert.match(LINE_ITEMS_SUMMARY_SQL, /LEFT JOIN quotation_line_items_sales s/);
  assert.match(LINE_ITEMS_SUMMARY_SQL, /s\.box_category,\s+s\.box_style/);
  // QUO-08: Remark EXECUTOR có trên landing để sửa giá trên hàng SKU không ghi đè Remark chưa tải.
  assert.match(LINE_ITEMS_SUMMARY_SQL, /ex.line_remark/);
  const mapped = mapLineItemSummaryRow({ line_number: 1, item_name: "A", box_category: "Thùng", box_style: "Thùng A1" });
  assert.equal(mapped.boxCategory, "Thùng");
  assert.equal(mapped.boxStyle, "Thùng A1");
  assert.equal(mapLineItemSummaryRow({ line_number: 2, item_name: "B" }).boxCategory, null);
});

test("LINE_ITEMS_SUMMARY_SQL: chi phí bản in / khuôn bế từ R&D (QUO-08 hàng SKU), không còn cột code (062)", () => {
  const { LINE_ITEMS_SUMMARY_SQL } = require("../src/services/quotationLanding");
  assert.match(
    LINE_ITEMS_SUMMARY_SQL,
    /LEFT JOIN quotation_line_items_rnd r\s+ON r\.quotation_code = li\.quotation_code AND r\.line_number = li\.line_number/
  );
  assert.match(LINE_ITEMS_SUMMARY_SQL, /r\.printing_plate_cost,\s+r\.die_cost/);
  assert.doesNotMatch(LINE_ITEMS_SUMMARY_SQL, /li\.code\b/);
});

test("mapLineItemSummaryRow: R&D chưa nhập chi phí → null cả hai", () => {
  const mapped = mapLineItemSummaryRow({ line_number: 1, item_name: "A", flute_type: "B" });
  assert.equal(mapped.printingPlateCost, null);
  assert.equal(mapped.dieCost, null);
});
