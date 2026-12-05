const test = require("node:test");
const assert = require("node:assert/strict");
const { validateSalesLineRow, validateSalesHeaderForSubmit } = require("../src/services/lineItems");
const {
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
} = require("../src/services/bm02LineLiterals");

function baseSubmitRow(overrides = {}) {
  return {
    item_name: "Thùng test",
    flute_type: "B",
    layer_count: 3,
    quantity: 1000,
    inner_length_mm: 400,
    inner_width_mm: 300,
    inner_height_mm: 200,
    length_mm: 400,
    width_mm: 300,
    height_mm: 200,
    outer_length_mm: 410,
    outer_width_mm: 310,
    outer_height_mm: null,
    production_volume: 5000,
    production_volume_unit: "/tháng",
    units_per_bundle: 50,
    bundles_per_pallet: null,
    outer_coating_spec: "Không",
    box_category: "Thùng nắp đối khẩu",
    box_style: "Dán",
    paper_structure_note: "3 lớp sóng B",
    paper_structure_1: "A",
    paper_structure_2: "B",
    paper_structure_3: "C",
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

function messageOf(err) {
  assert.ok(err, "expected a validation error");
  return JSON.parse(err.body).error.message;
}

test("validateSalesLineRow: outer needs two sides even when the inner set is full", () => {
  const err = validateSalesLineRow(
    baseSubmitRow({ outer_length_mm: 410, outer_width_mm: null, outer_height_mm: null })
  );
  assert.match(messageOf(err), /Outer dimensions require at least two sides/);
});

test("validateSalesLineRow: inner dimensions are optional", () => {
  const err = validateSalesLineRow(
    baseSubmitRow({
      inner_length_mm: null,
      inner_width_mm: null,
      inner_height_mm: null,
      length_mm: 410,
      width_mm: 310,
      height_mm: 310,
    })
  );
  assert.equal(err, null);
});

test("validateSalesLineRow: productionVolume and its unit are required", () => {
  for (const patch of [
    { production_volume: null, production_volume_unit: null },
    { production_volume: 0 },
    { production_volume_unit: null },
  ]) {
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow(patch))), /productionVolume|both be set/, JSON.stringify(patch));
  }
});

test("validateSalesLineRow: unitsPerBundle >= 1 is required", () => {
  for (const units_per_bundle of [null, 0]) {
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ units_per_bundle }))), /unitsPerBundle/);
  }
});

test("validateSalesLineRow: bundlesPerPallet is required only when pallet-strapped", () => {
  assert.equal(validateSalesLineRow(baseSubmitRow({ pallet_stack_strapped: false, bundles_per_pallet: null })), null);
  assert.equal(validateSalesLineRow(baseSubmitRow({ pallet_stack_strapped: true, bundles_per_pallet: 10 })), null);
  for (const bundles_per_pallet of [null, 0]) {
    assert.match(
      messageOf(validateSalesLineRow(baseSubmitRow({ pallet_stack_strapped: true, bundles_per_pallet }))),
      /bundlesPerPallet/
    );
  }
});

test("validateSalesLineRow: outerCoatingSpec is required with outerCoating", () => {
  for (const outer_coating_spec of [null, "   "]) {
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ outer_coating_spec }))), /outerCoatingSpec/);
  }
});

test("validateSalesLineRow: paper layers must be 1..layerCount (gap in the middle)", () => {
  const err = validateSalesLineRow(baseSubmitRow({ paper_structure_2: null }));
  assert.match(messageOf(err), /paperStructure2 is required/);
});

test("validateSalesLineRow: paper layer beyond layerCount rejected", () => {
  const err = validateSalesLineRow(baseSubmitRow({ paper_structure_4: "X" }));
  assert.match(messageOf(err), /paperStructure4 must be empty/);
});

test("validateSalesLineRow: blank paper layer counts as missing", () => {
  const err = validateSalesLineRow(baseSubmitRow({ paper_structure_3: "  " }));
  assert.match(messageOf(err), /paperStructure3 is required/);
});

test("validateSalesLineRow: layerCount must be 2, 3, 5 or 7", () => {
  for (const layer_count of [1, 4, 6, 8]) {
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ layer_count }))), /layerCount must be one of/, String(layer_count));
  }
});

test("validateSalesLineRow: fluteType must match layerCount", () => {
  const bad = [
    { layer_count: 3, flute_type: "BC" },
    { layer_count: 2, flute_type: "AB" },
    { layer_count: 5, flute_type: "B" },
    { layer_count: 7, flute_type: "BC" },
  ];
  for (const patch of bad) {
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow(patch))), /fluteType must be one of/, JSON.stringify(patch));
  }
});

// Rule giá trị trước đây chặn ở Lưu nháp, nay submit kiểm (Lưu nháp không chặn rule nào trừ khách + liên hệ).
test("validateSalesLineRow: text quá độ dài tối đa → 400", () => {
  const cases = [
    ["item_name", 500, /itemName/],
    ["fg_code", 100, /fgCode/],
    ["box_category", 200, /boxCategory/],
    ["box_style", 200, /boxStyle/],
    ["paper_structure_1", 500, /paperStructure1/],
    ["outer_coating", 500, /outerCoating /],
    ["outer_coating_spec", 500, /outerCoatingSpec/],
    ["delivery_location", 500, /deliveryLocation/],
    ["sales_line_note", 4000, /salesLineNote/],
  ];
  for (const [col, max, re] of cases) {
    assert.equal(validateSalesLineRow(baseSubmitRow({ [col]: "x".repeat(max) })), null, `${col} = ${max} ký tự hợp lệ`);
    assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ [col]: "x".repeat(max + 1) }))), re, col);
  }
  assert.match(
    messageOf(validateSalesLineRow(baseSubmitRow({ burst_with_driver_note: "1".repeat(2001) }))),
    /burstWithDriverNote/
  );
  assert.match(
    messageOf(
      validateSalesLineRow(
        baseSubmitRow({ lamination_kind: "Cán màng mặt ngoài", lamination_spec: "x".repeat(501) })
      )
    ),
    /laminationSpec/
  );
});

test("validateSalesLineRow: kích thước trong/ngoài đã nhập phải > 0", () => {
  assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ inner_height_mm: 0 }))), /Inner dimensions must be > 0/);
  assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ inner_length_mm: -5 }))), /Inner dimensions must be > 0/);
  assert.match(messageOf(validateSalesLineRow(baseSubmitRow({ outer_height_mm: -1 }))), /Outer dimensions must be > 0/);
  assert.equal(validateSalesLineRow(baseSubmitRow({ inner_height_mm: null })), null, "lọt lòng 1–2 chiều vẫn được");
});

test("validateSalesLineRow: bundlesPerPallet đã nhập phải >= 1 kể cả khi không xếp pallet đai", () => {
  assert.match(
    messageOf(validateSalesLineRow(baseSubmitRow({ pallet_stack_strapped: false, bundles_per_pallet: 0 }))),
    /bundlesPerPallet/
  );
});

test("validateSalesLineRow: chống thấm / cán màng ngoài tập giá trị → 400", () => {
  assert.match(
    messageOf(validateSalesLineRow(baseSubmitRow({ moisture_resistance: "Tùy", moisture_resistance_tc: 5 }))),
    /Invalid moistureResistance/
  );
  assert.match(
    messageOf(validateSalesLineRow(baseSubmitRow({ lamination_kind: "Tùy", lamination_spec: "BOPP" }))),
    /Invalid laminationKind/
  );
});

test("validateSalesLineRow: màng co và không màng co cùng bật → 400", () => {
  assert.match(
    messageOf(validateSalesLineRow(baseSubmitRow({ shrink_wrap: true, no_shrink_wrap: true }))),
    /Shrink wrap/
  );
  assert.equal(validateSalesLineRow(baseSubmitRow({ shrink_wrap: true, no_shrink_wrap: false })), null);
});

test("validateSalesHeaderForSubmit: header chu kỳ quá độ dài → 400", () => {
  assert.equal(validateSalesHeaderForSubmit(undefined), null);
  assert.equal(validateSalesHeaderForSubmit({ desired_delivery_time: "x".repeat(200) }), null);
  for (const [col, max, re] of [
    ["printing_description", 4000, /printingDescription/],
    ["delivery_location", 500, /deliveryLocation/],
    ["desired_delivery_time", 200, /desiredDeliveryTime/],
    ["sales_note", 4000, /salesNote/],
    ["additional_requirements", 4000, /additionalRequirements/],
  ]) {
    assert.match(messageOf(validateSalesHeaderForSubmit({ [col]: "x".repeat(max + 1) })), re);
  }
});

test("validateSalesLineRow: valid flute/layer pairs pass", () => {
  const paper = { paper_structure_4: "D", paper_structure_5: "E", paper_structure_6: "F", paper_structure_7: "G" };
  assert.equal(validateSalesLineRow(baseSubmitRow({ layer_count: 2, flute_type: "E", paper_structure_3: null })), null);
  assert.equal(validateSalesLineRow(baseSubmitRow({ layer_count: 5, flute_type: "BC", paper_structure_4: "D", paper_structure_5: "E" })), null);
  assert.equal(validateSalesLineRow(baseSubmitRow({ layer_count: 7, flute_type: "CTE", ...paper })), null);
});
