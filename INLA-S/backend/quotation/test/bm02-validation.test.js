const test = require("node:test");
const assert = require("node:assert/strict");
const { parseSalesLineItemInput } = require("../src/services/validation");
const { validateSalesLineRow } = require("../src/services/lineItems");
const {
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
} = require("../src/services/bm02LineLiterals");

function baseSubmitRow(overrides = {}) {
  return {
    item_name: "Thùng test",
    flute_type: "BC",
    layer_count: 3,
    quantity: 1000,
    inner_length_mm: 400,
    inner_width_mm: 300,
    inner_height_mm: 200,
    length_mm: 400,
    width_mm: 300,
    height_mm: 200,
    outer_length_mm: null,
    outer_width_mm: null,
    outer_height_mm: null,
    box_category: "Thùng nắp đối khẩu",
    box_style: "Dán",
    paper_structure_note: "3 lớp sóng B",
    product_weight_g: 12000,
    burst_with_driver_note: "14",
    compression_strength_note: "8",
    print_color_count: 0,
    ink_coverage_band: null,
    moisture_resistance: MOISTURE_RESISTANCE_NONE,
    moisture_resistance_tc: null,
    lamination_kind: LAMINATION_KIND_NONE,
    lamination_spec: null,
    outer_coating: "Không phủ ngoài",
    delivery_location: "TP.HCM",
    pallet_stack_strapped: false,
    pallet_stack_unstrapped: false,
    ...overrides,
  };
}

test("parseSalesLineItemInput: lamination/laminationTc aliases", () => {
  const line = parseSalesLineItemInput(
    {
      lineNumber: 1,
      itemName: "A",
      fluteType: "BC",
      layerCount: 3,
      quantity: 10,
      innerLengthMm: 10,
      innerWidthMm: 10,
      innerHeightMm: 10,
      lamination: "Cán màng mặt ngoài",
      laminationTc: "BOPP 18µm",
    },
    0,
    { required: true }
  );
  assert.equal(line.laminationKind, "Cán màng mặt ngoài");
  assert.equal(line.laminationSpec, "BOPP 18µm");
});

test("parseSalesLineItemInput: printColorCount 0 clears inkCoverageBand", () => {
  const line = parseSalesLineItemInput(
    {
      lineNumber: 1,
      itemName: "A",
      fluteType: "BC",
      layerCount: 3,
      quantity: 10,
      innerLengthMm: 10,
      innerWidthMm: 10,
      innerHeightMm: 10,
      printColorCount: 0,
      inkCoverageBand: "le_50",
    },
    0,
    { required: true }
  );
  assert.equal(line.printColorCount, 0);
  assert.equal(line.inkCoverageBand, null);
});

test("parseSalesLineItemInput: printColorCount 3 keeps ink when provided", () => {
  const line = parseSalesLineItemInput(
    {
      lineNumber: 1,
      itemName: "A",
      fluteType: "BC",
      layerCount: 3,
      quantity: 10,
      innerLengthMm: 10,
      innerWidthMm: 10,
      innerHeightMm: 10,
      printColorCount: 3,
      inkCoverageBand: "le_70",
    },
    0,
    { required: true }
  );
  assert.equal(line.printColorCount, 3);
  assert.equal(line.inkCoverageBand, "le_70");
});

test("parseSalesLineItemInput: outer two sides without inner", () => {
  const line = parseSalesLineItemInput(
    {
      lineNumber: 1,
      itemName: "A",
      fluteType: "BC",
      layerCount: 3,
      quantity: 10,
      outerLengthMm: 500,
      outerWidthMm: 400,
    },
    0,
    { required: true }
  );
  assert.equal(line.innerLengthMm, null);
  assert.equal(line.outerLengthMm, 500);
  assert.equal(line.lengthMm, 500);
});

test("validateSalesLineRow: minimal row passes submit rules", () => {
  const err = validateSalesLineRow(baseSubmitRow());
  assert.equal(err, null);
});

test("validateSalesLineRow: print > 0 requires inkCoverageBand", () => {
  const err = validateSalesLineRow(
    baseSubmitRow({ print_color_count: 2, ink_coverage_band: null })
  );
  assert.ok(err);
  const payload = JSON.parse(err.body);
  assert.match(payload.error.message, /inkCoverageBand/);
});

test("validateSalesLineRow: outer two sides without inner", () => {
  const err = validateSalesLineRow(
    baseSubmitRow({
      inner_length_mm: null,
      inner_width_mm: null,
      inner_height_mm: null,
      length_mm: 500,
      width_mm: 500,
      height_mm: 500,
      outer_length_mm: 510,
      outer_width_mm: 410,
      outer_height_mm: null,
    })
  );
  assert.equal(err, null);
});

test("validateSalesLineRow: moisture TC required when enabled", () => {
  const err = validateSalesLineRow(
    baseSubmitRow({
      moisture_resistance: "Chống thấm mặt ngoài",
      moisture_resistance_tc: null,
    })
  );
  assert.ok(err);
});
