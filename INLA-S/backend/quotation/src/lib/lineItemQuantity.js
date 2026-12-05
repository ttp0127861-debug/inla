const { fail } = require("./http");
const {
  QUANTITY_UNIT_VALUES,
  PRODUCTION_VOLUME_UNIT_VALUES,
  DEFAULT_QUANTITY_UNIT,
} = require("../services/bm02LineLiterals");

/** Submit (DB row, snake_case): tập đơn vị và cặp sản lượng/đơn vị. Lưu nháp không gọi hàm này. */
function validateLineItemQuantityPairFromDb(row) {
  const vol = row.production_volume;
  const volUnit = row.production_volume_unit;
  const qUnit = row.quantity_unit ?? DEFAULT_QUANTITY_UNIT;

  if (qUnit && !QUANTITY_UNIT_VALUES.includes(qUnit)) {
    return fail(400, "VALIDATION_ERROR", "Invalid quantityUnit on line item.");
  }
  if (vol != null && Number(vol) <= 0) {
    return fail(400, "VALIDATION_ERROR", "productionVolume must be greater than 0 when set.");
  }
  if (volUnit && !PRODUCTION_VOLUME_UNIT_VALUES.includes(volUnit)) {
    return fail(400, "VALIDATION_ERROR", "Invalid productionVolumeUnit on line item.");
  }
  if ((vol == null) !== (volUnit == null)) {
    return fail(400, "VALIDATION_ERROR", "productionVolume and productionVolumeUnit must both be set or both null.");
  }
  return null;
}

module.exports = {
  validateLineItemQuantityPairFromDb,
  DEFAULT_QUANTITY_UNIT,
};