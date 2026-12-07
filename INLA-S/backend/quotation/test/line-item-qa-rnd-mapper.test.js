const test = require("node:test");
const assert = require("node:assert/strict");
const { mapLineItemQaRow, mapLineItemRndRow } = require("../src/services/mappers");
const { validateRndLineShape } = require("../src/services/qaRndLinePayload");
const { rndLineRuleError } = require("../src/services/rndLineRules");

test("mapLineItemQaRow: missing row — null fields, lineNumber kept", () => {
  const mapped = mapLineItemQaRow(null, 2);
  assert.equal(mapped.lineNumber, 2);
  assert.equal(mapped.runBurstStandard, null);
  assert.equal(mapped.runMoistureResistance, null);
  assert.equal(mapped.runMoistureResistanceTc, null);
  assert.equal(mapped.runPaperStructures, null);
  assert.equal("burstStandard" in mapped, false);
  assert.equal("qualityAssessmentResult" in mapped, false);
});

test("mapLineItemQaRow: TC numeric → number; jsonb kết cấu giấy giữ nguyên", () => {
  const mapped = mapLineItemQaRow(
    {
      line_number: 1,
      run_moisture_resistance: "Chống thấm 2 mặt",
      run_moisture_resistance_tc: "140.00",
      run_paper_structures: [{ paperTypes: ["K"], basisWeights: ["150"] }],
    },
    1
  );
  assert.equal(mapped.runMoistureResistanceTc, 140);
  assert.equal(mapped.runMoistureResistance, "Chống thấm 2 mặt");
  assert.deepEqual(mapped.runPaperStructures, [{ paperTypes: ["K"], basisWeights: ["150"] }]);
});

test("mapLineItemRndRow: maps DB columns to camelCase", () => {
  const mapped = mapLineItemRndRow(
    {
      line_number: 1,
      printing_plate_cost: "1500.50",
      die_cost: 0,
      production_plan: "plan",
      rnd_note: null,
      layout_code: "L1",
      die_code: null,
      layout_quote_code: null,
      die_quote_code: null,
      flute_kind: "BC",
      creasing: null,
      sheet_size: null,
      flute_other: null,
      print_other_notes: null,
      finish_glue: null,
      finish_staple: null,
      finish_die_cut: null,
      film_lamination: null,
      bundling_method: null,
      pallet_notes: null,
      pallet_cartons_per_layer: 12,
      pallet_layers: 5,
      pallet_wrap_rounds: 0,
    },
    1
  );
  assert.equal(mapped.lineNumber, 1);
  assert.equal(mapped.printingPlateCost, 1500.5);
  assert.equal(mapped.fluteKind, "BC");
  assert.equal(mapped.palletCartonsPerLayer, 12);
  assert.equal(mapped.palletLayers, 5);
  assert.equal(mapped.palletWrapRounds, 0);
});

const validRnd = (overrides = {}) => ({
  lineNumber: 1,
  printingPlateCost: 1,
  dieCost: 0,
  productionPlan: "step",
  palletCartonsPerLayer: 10,
  palletLayers: 4,
  palletWrapRounds: 0,
  ...overrides,
});

test("validateRndLineShape: chi phí 0 và màng 0 hợp lệ; thiếu số thùng/lớp → 400", () => {
  assert.equal(validateRndLineShape(validRnd()), null);
  const bad = validateRndLineShape(validRnd({ palletCartonsPerLayer: null }));
  assert.equal(bad?.statusCode, 400);
  assert.match(bad.body, /số thùng\/lớp pallet/);
});

test("rndLineRuleError: từng luật bắt buộc và khoảng", () => {
  const cases = [
    [{ printingPlateCost: null }, /Chi phí bản in/],
    [{ printingPlateCost: -1 }, /Chi phí bản in/],
    [{ dieCost: undefined }, /Chi phí khuôn bế/],
    [{ productionPlan: "  " }, /Phương án sản xuất/],
    [{ palletCartonsPerLayer: 17 }, /10–16/],
    [{ palletLayers: 3 }, /4–7/],
    [{ palletWrapRounds: 11 }, /0–10/],
    [{ palletWrapRounds: null }, /0–10/],
    [{ printPlates: [{ plateNo: 2, anilox: "12345" }] }, /P2: Anilox/],
    [{ printPlates: [{ plateNo: 3, anilox: "9a" }] }, /P3: Anilox/],
    [{ printPlates: [{ plateNo: 1, trame: "150 LPI" }] }, /P1: Trame/],
    [{ printPlates: [{ plateNo: 1, trame: "52" }] }, /P1: Trame/],
  ];
  for (const [patch, re] of cases) assert.match(rndLineRuleError(validRnd(patch)) ?? "", re, JSON.stringify(patch));
  assert.equal(rndLineRuleError(validRnd({ printPlates: [{ plateNo: 1, trame: "100", anilox: "1200" }] })), null);
});
