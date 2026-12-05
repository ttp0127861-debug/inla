const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDraftSave } = require("../src/services/validation");
const { validateLineItemQuantityPairFromDb } = require("../src/lib/lineItemQuantity");

const C = "11111111-1111-4111-8111-111111111111";
const K = "22222222-2222-4222-8222-222222222222";
const draftLine = (o) => parseDraftSave({ customerId: C, contactId: K, lineItems: [{ lineNumber: 1, ...o }] }).lineItems[0];

// Lưu nháp không chặn đơn vị / cặp sản lượng: lưu nguyên, submit mới kiểm.
test("Lưu nháp: đơn vị ngoài tập và sản lượng thiếu đơn vị vẫn lưu nguyên", () => {
  const line = draftLine({ quantityUnit: "/năm", productionVolume: 10, productionVolumeUnit: "/ngày" });
  assert.equal(line.header.quantityUnit, "/năm");
  assert.equal(line.header.productionVolume, 10);
  assert.equal(line.header.productionVolumeUnit, "/ngày");
  assert.equal(draftLine({ productionVolume: 10 }).header.productionVolumeUnit, null);
});

test("submit: quantityUnit ngoài tập → 400", () => {
  const err = validateLineItemQuantityPairFromDb({ quantity_unit: "/năm", production_volume: null, production_volume_unit: null });
  assert.equal(err?.statusCode, 400);
  assert.match(JSON.parse(err.body).error.message, /quantityUnit/);
});

test("submit: productionVolumeUnit ngoài tập → 400", () => {
  const err = validateLineItemQuantityPairFromDb({ quantity_unit: "/tháng", production_volume: 5, production_volume_unit: "/ngày" });
  assert.equal(err?.statusCode, 400);
  assert.match(JSON.parse(err.body).error.message, /productionVolumeUnit/);
});

test("submit: quantity_unit NULL dùng mặc định /đơn hàng", () => {
  assert.equal(
    validateLineItemQuantityPairFromDb({ quantity_unit: null, production_volume: 5, production_volume_unit: "/năm" }),
    null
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
