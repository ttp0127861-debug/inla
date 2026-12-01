const test = require("node:test");
const assert = require("node:assert/strict");
const { parseLineItemsForDraft } = require("../src/services/validation");
const { validateLineItemQuantityPairFromDb } = require("../src/lib/lineItemQuantity");

const baseLine = {
  itemName: "Thùng",
  fluteType: "BC",
  layerCount: 3,
  quantity: 100,
  boxCategory: "A",
  boxStyle: "B",
  paperStructureNote: "x",
  productWeightG: 10,
  burstWithDriverNote: "1",
  compressionStrengthNote: "1",
  moistureResistance: "Không chống thấm",
  laminationKind: "Không cán màng",
  outerCoating: "Không",
  deliveryLocation: "HN",
  innerLengthMm: 1,
  innerWidthMm: 1,
  innerHeightMm: 1,
};

test("parseLineItemsForDraft: default quantityUnit when omitted", () => {
  const [line] = parseLineItemsForDraft([{ ...baseLine }]);
  assert.equal(line.quantityUnit, "/đơn hàng");
  assert.equal(line.productionVolume, null);
  assert.equal(line.productionVolumeUnit, null);
});

test("parseLineItemsForDraft: valid production volume pair", () => {
  const [line] = parseLineItemsForDraft([
    {
      ...baseLine,
      quantityUnit: "/tháng",
      productionVolume: 5000,
      productionVolumeUnit: "/năm",
    },
  ]);
  assert.equal(line.quantityUnit, "/tháng");
  assert.equal(line.productionVolume, 5000);
  assert.equal(line.productionVolumeUnit, "/năm");
});

test("parseLineItemsForDraft: invalid quantityUnit", () => {
  assert.throws(
    () => parseLineItemsForDraft([{ ...baseLine, quantityUnit: "/năm" }]),
    /quantityUnit/
  );
});

test("parseLineItemsForDraft: productionVolume without unit", () => {
  assert.throws(
    () => parseLineItemsForDraft([{ ...baseLine, productionVolume: 10 }]),
    /productionVolumeUnit/
  );
});

test("validateLineItemQuantityPairFromDb: mismatched pair", () => {
  const err = validateLineItemQuantityPairFromDb({
    quantity_unit: "/đơn hàng",
    production_volume: 5,
    production_volume_unit: null,
  });
  assert.equal(err?.statusCode, 400);
});