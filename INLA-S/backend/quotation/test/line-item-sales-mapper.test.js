const test = require("node:test");
const assert = require("node:assert/strict");
const { mapLineItemSalesRow } = require("../src/services/mappers");

test("mapLineItemSalesRow: maps DB columns to camelCase", () => {
  const mapped = mapLineItemSalesRow({
    line_number: 1,
    box_category: "Thùng nắp",
    box_style: "A1",
    paper_structure_1: "Kraft",
    paper_structure_2: "Sóng B",
    paper_structure_3: "Kraft",
    paper_structure_4: null,
    paper_structure_5: null,
    paper_structure_6: null,
    paper_structure_7: null,
    burst_with_driver_note: "12.5",
    compression_strength_note: "8",
    product_weight_g: 200,
    print_color_count: 2,
    ink_coverage_band: "band_2",
    moisture_resistance: "Không chống thấm",
    moisture_resistance_tc: null,
    lamination_kind: "Không cán màng",
    lamination_spec: null,
    outer_coating: "Không",
    outer_coating_spec: null,
    units_per_bundle: 10,
    bundles_per_pallet: 20,
    pallet_stack_strapped: true,
    pallet_stack_unstrapped: false,
    pallet_column_strap: true,
    shrink_wrap: false,
    no_shrink_wrap: true,
    delivery_location: "HN",
    sales_line_note: "note",
  });
  assert.equal(mapped.lineNumber, 1);
  assert.equal(mapped.boxCategory, "Thùng nắp");
  assert.equal(mapped.paperStructure1, "Kraft");
  assert.equal(mapped.paperStructure2, "Sóng B");
  assert.equal(mapped.paperStructure3, "Kraft");
  assert.equal(mapped.paperStructure4, null);
  assert.equal(mapped.paperStructure7, null);
  assert.equal(Object.hasOwn(mapped, "paperStructureNote"), false);
  assert.equal(mapped.productWeightG, 200);
  assert.equal(mapped.moistureResistanceTc, null);
  assert.equal(mapped.palletStackStrapped, true);
  assert.equal(mapped.burstWithDriverNote, "12.5");
});

test("mapLineItemSalesRow: missing sales row — all nulls, lineNumber kept", () => {
  const mapped = mapLineItemSalesRow(null, 3);
  assert.equal(mapped.lineNumber, 3);
  assert.equal(mapped.boxCategory, null);
  assert.equal(mapped.paperStructure1, null);
  assert.equal(mapped.paperStructure7, null);
  assert.equal(Object.hasOwn(mapped, "paperStructureNote"), false);
  assert.equal(mapped.palletColumnStrap, null);
});