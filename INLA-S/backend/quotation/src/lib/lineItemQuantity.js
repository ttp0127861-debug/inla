const { fail } = require("./http");
const {
  QUANTITY_UNIT_VALUES,
  PRODUCTION_VOLUME_UNIT_VALUES,
  DEFAULT_QUANTITY_UNIT,
  cleanQuantityUnit,
  cleanProductionVolumeUnit,
} = require("../services/bm02LineLiterals");

function parseLineItemQuantityFields(item, index, { cleanInt }) {
  const quantityUnitRaw = item.quantityUnit;
  let quantityUnit;
  if (quantityUnitRaw === undefined || quantityUnitRaw === null || quantityUnitRaw === "") {
    quantityUnit = DEFAULT_QUANTITY_UNIT;
  } else {
    quantityUnit = cleanQuantityUnit(quantityUnitRaw);
    if (quantityUnit === null) throw new Error(`INVALID:lineItems[${index}].quantityUnit`);
  }

  const productionVolume =
    item.productionVolume === undefined || item.productionVolume === null || item.productionVolume === ""
      ? null
      : cleanInt(item.productionVolume, 1);
  if (
    item.productionVolume !== undefined &&
    item.productionVolume !== null &&
    item.productionVolume !== "" &&
    productionVolume === null
  ) {
    throw new Error(`INVALID:lineItems[${index}].productionVolume`);
  }

  let productionVolumeUnit = null;
  if (item.productionVolumeUnit !== undefined && item.productionVolumeUnit !== null && item.productionVolumeUnit !== "") {
    productionVolumeUnit = cleanProductionVolumeUnit(item.productionVolumeUnit);
    if (productionVolumeUnit === null) {
      throw new Error(`INVALID:lineItems[${index}].productionVolumeUnit`);
    }
  }

  if (productionVolume != null && !productionVolumeUnit) {
    throw new Error(`INVALID:lineItems[${index}].productionVolumeUnit`);
  }
  if (productionVolume == null && productionVolumeUnit) {
    throw new Error(`INVALID:lineItems[${index}].productionVolume`);
  }

  return { quantityUnit, productionVolume, productionVolumeUnit };
}

/** Submit / DB row shape (snake_case). Format only — production volume not required on submit. */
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
  parseLineItemQuantityFields,
  validateLineItemQuantityPairFromDb,
  DEFAULT_QUANTITY_UNIT,
};