const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { mapLineItem } = require("./mappers");
const {
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  LINE_ITEMS_FLAT_SELECT,
} = require("./lineItemBm02");
const {
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
  MOISTURE_RESISTANCE_VALUES,
  LAMINATION_KIND_VALUES,
  FLUTE_TYPES_BY_LAYER_COUNT,
} = require("./bm02LineLiterals");
const {
  outerAtLeastTwo,
} = require("./bm02Dimensions");
const { validateLineItemQuantityPairFromDb } = require("../lib/lineItemQuantity");

const DECIMAL_NOTE_RE = /^\d+(\.\d+)?$/;

async function fetchLineItemRows(quotationCode) {
  const result = await query(
    `${LINE_ITEMS_FLAT_SELECT}
     WHERE li.quotation_code = $1
     ORDER BY li.line_number`,
    [quotationCode]
  );
  return result.rows;
}

async function loadLineItems(quotationCode) {
  return (await fetchLineItemRows(quotationCode)).map(mapLineItem);
}

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function numericNoteOk(value) {
  return nonEmptyText(value) && DECIMAL_NOTE_RE.test(String(value).trim());
}

function validateSalesLineRow(row) {
  const qtyErr = validateLineItemQuantityPairFromDb(row);
  if (qtyErr) return qtyErr;
  if (!nonEmptyText(row.item_name)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires itemName (LIN-02).");
  }
  if (!nonEmptyText(row.flute_type)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires fluteType (LIN-03).");
  }
  if (row.layer_count == null || Number(row.layer_count) <= 0) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires layerCount > 0 (LIN-10).");
  }
  // Same closed set and flute/layer pairing as DB trigger 043 (so submit returns 400, not a DB error).
  const allowedFlutes = FLUTE_TYPES_BY_LAYER_COUNT[Number(row.layer_count)];
  if (!allowedFlutes) {
    return fail(400, "VALIDATION_ERROR", "layerCount must be one of 2, 3, 5, 7 (LIN-10).");
  }
  if (!allowedFlutes.includes(String(row.flute_type).trim())) {
    return fail(
      400,
      "VALIDATION_ERROR",
      `fluteType must be one of ${allowedFlutes.join(", ")} for layerCount ${row.layer_count} (LIN-03).`
    );
  }
  if (row.quantity == null || Number(row.quantity) < 1) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires quantity >= 1 (LIN-08).");
  }

  // Same as the form (QUO-02): outer dimensions need at least two sides > 0; inner dimensions are optional.
  if (!outerAtLeastTwo(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm)) {
    return fail(400, "VALIDATION_ERROR", "Outer dimensions require at least two sides > 0 (LIN-04o…06o).");
  }
  if (row.production_volume == null || Number(row.production_volume) < 1 || !nonEmptyText(row.production_volume_unit)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires productionVolume >= 1 and productionVolumeUnit.");
  }

  if (!nonEmptyText(row.box_category)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires boxCategory.");
  }
  if (!nonEmptyText(row.box_style)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires boxStyle.");
  }
  // Paper layers 1..layerCount filled, layerCount+1..7 empty (blank = null) — same as DB trigger 043.
  const layers = Number(row.layer_count);
  for (let i = 1; i <= 7; i += 1) {
    const filled = nonEmptyText(row[`paper_structure_${i}`]);
    if (i <= layers && !filled) {
      return fail(400, "VALIDATION_ERROR", `paperStructure${i} is required for layerCount ${layers}.`);
    }
    if (i > layers && filled) {
      return fail(400, "VALIDATION_ERROR", `paperStructure${i} must be empty for layerCount ${layers}.`);
    }
  }
  if (row.product_weight_g == null || Number(row.product_weight_g) <= 0) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires productWeightG > 0.");
  }
  if (!numericNoteOk(row.burst_with_driver_note)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires burstWithDriverNote (numeric kgf/cm²).");
  }
  if (!numericNoteOk(row.compression_strength_note)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires compressionStrengthNote (numeric kgf/cm²).");
  }

  const colors = row.print_color_count != null ? Number(row.print_color_count) : 0;
  if (colors < 0 || colors > 7) {
    return fail(400, "VALIDATION_ERROR", "printColorCount must be between 0 and 7.");
  }
  if (colors > 0 && !row.ink_coverage_band) {
    return fail(400, "VALIDATION_ERROR", "inkCoverageBand is required when printColorCount > 0.");
  }
  if (colors === 0 && row.ink_coverage_band) {
    return fail(400, "VALIDATION_ERROR", "inkCoverageBand must be null when printColorCount is 0.");
  }

  if (!nonEmptyText(row.moisture_resistance)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires moistureResistance.");
  }
  if (
    row.moisture_resistance !== MOISTURE_RESISTANCE_NONE &&
    (row.moisture_resistance_tc == null || Number(row.moisture_resistance_tc) <= 0)
  ) {
    return fail(400, "VALIDATION_ERROR", "moistureResistanceTc is required when moisture resistance is enabled.");
  }

  if (!nonEmptyText(row.lamination_kind)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires laminationKind.");
  }
  if (
    row.lamination_kind !== LAMINATION_KIND_NONE &&
    !nonEmptyText(row.lamination_spec)
  ) {
    return fail(400, "VALIDATION_ERROR", "laminationSpec is required when lamination is enabled.");
  }

  if (!nonEmptyText(row.outer_coating)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires outerCoating.");
  }
  if (!nonEmptyText(row.outer_coating_spec)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires outerCoatingSpec when outerCoating is set.");
  }
  if (row.units_per_bundle == null || Number(row.units_per_bundle) < 1) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires unitsPerBundle >= 1.");
  }
  if (row.pallet_stack_strapped === true && (row.bundles_per_pallet == null || Number(row.bundles_per_pallet) < 1)) {
    return fail(400, "VALIDATION_ERROR", "bundlesPerPallet >= 1 is required when palletStackStrapped is true.");
  }
  if (!nonEmptyText(row.delivery_location)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires deliveryLocation (LIN-14).");
  }

  if (row.pallet_stack_strapped === true && row.pallet_stack_unstrapped === true) {
    return fail(400, "VALIDATION_ERROR", "Pallet stack strapped and unstrapped cannot both be true.");
  }

  return validateSalesLineRowValues(row);
}

/**
 * Rule giá trị trước đây chặn ở Lưu nháp (nay Lưu nháp không chặn rule nào, chỉ cần khách + liên hệ).
 * Submit kiểm thay để báo giá rời nháp không mang dữ liệu sai: khoảng giá trị, tập giá trị, độ dài, cặp cờ.
 */
const LINE_TEXT_MAX = [
  ["item_name", "itemName", 500],
  ["fg_code", "fgCode", 100],
  ["flute_type", "fluteType", 100],
  ["box_category", "boxCategory", 200],
  ["box_style", "boxStyle", 200],
  ...[1, 2, 3, 4, 5, 6, 7].map((i) => [`paper_structure_${i}`, `paperStructure${i}`, 500]),
  ["lamination_spec", "laminationSpec", 500],
  ["outer_coating", "outerCoating", 500],
  ["outer_coating_spec", "outerCoatingSpec", 500],
  ["delivery_location", "deliveryLocation", 500],
  ["burst_with_driver_note", "burstWithDriverNote", 2000],
  ["compression_strength_note", "compressionStrengthNote", 2000],
  ["sales_line_note", "salesLineNote", 4000],
];

function textTooLong(value, max) {
  return typeof value === "string" && value.trim().length > max;
}

function setAndNotPositive(value) {
  return value != null && !(Number(value) > 0);
}

function validateSalesLineRowValues(row) {
  for (const [col, field, max] of LINE_TEXT_MAX) {
    if (textTooLong(row[col], max)) {
      return fail(400, "VALIDATION_ERROR", `${field} must be at most ${max} characters.`);
    }
  }
  for (const side of ["length", "width", "height"]) {
    if (setAndNotPositive(row[`inner_${side}_mm`])) {
      return fail(400, "VALIDATION_ERROR", "Inner dimensions must be > 0 when set (LIN-04…06).");
    }
    if (setAndNotPositive(row[`outer_${side}_mm`])) {
      return fail(400, "VALIDATION_ERROR", "Outer dimensions must be > 0 when set (LIN-04o…06o).");
    }
  }
  if (row.bundles_per_pallet != null && Number(row.bundles_per_pallet) < 1) {
    return fail(400, "VALIDATION_ERROR", "bundlesPerPallet must be >= 1 when set.");
  }
  if (!MOISTURE_RESISTANCE_VALUES.includes(String(row.moisture_resistance).trim())) {
    return fail(400, "VALIDATION_ERROR", "Invalid moistureResistance.");
  }
  if (!LAMINATION_KIND_VALUES.includes(String(row.lamination_kind).trim())) {
    return fail(400, "VALIDATION_ERROR", "Invalid laminationKind.");
  }
  if (row.shrink_wrap === true && row.no_shrink_wrap === true) {
    return fail(400, "VALIDATION_ERROR", "Shrink wrap and no shrink wrap cannot both be true.");
  }
  return null;
}

/** Header của chu kỳ (`quotation_sales_data`): độ dài trước đây chặn ở Lưu nháp, nay kiểm khi submit. */
const SALES_HEADER_TEXT_MAX = [
  ["printing_description", "printingDescription", 4000],
  ["delivery_location", "deliveryLocation", 500],
  ["desired_delivery_time", "desiredDeliveryTime", 200],
  ["sales_note", "salesNote", 4000],
  ["additional_requirements", "additionalRequirements", 4000],
];

function validateSalesHeaderForSubmit(headerRow) {
  if (!headerRow) return null;
  for (const [col, field, max] of SALES_HEADER_TEXT_MAX) {
    if (textTooLong(headerRow[col], max)) {
      return fail(400, "VALIDATION_ERROR", `${field} must be at most ${max} characters.`);
    }
  }
  return null;
}

function validateLineItemsForSubmit(rows) {
  if (!rows.length) {
    return fail(400, "VALIDATION_ERROR", "At least one line item is required to submit.");
  }
  for (const row of rows) {
    const err = validateSalesLineRow(row);
    if (err) return err;
  }
  return null;
}

async function applyConsolidationLinePatches(event, quotationCode, patches) {
  if (!patches?.length) return null;
  const results = await runWithRequestContext(event, (txn) =>
    patches.map((patch) =>
      txn.query(
        `UPDATE quotation_line_execution SET
           unit_price = COALESCE($3, unit_price),
           line_remark = COALESCE($4, line_remark),
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2
         RETURNING line_number`,
        [quotationCode, patch.lineNumber, patch.unitPrice, patch.lineRemark]
      )
    )
  );
  const missing = patches.length - results.filter((r) => r.rowCount > 0).length;
  if (missing > 0) {
    return fail(400, "VALIDATION_ERROR", "One or more consolidation lineItems do not match this quotation.");
  }
  return null;
}

async function validateConsolidationLinePrices(quotationCode) {
  const result = await query(
    `SELECT
       count(*)::int AS total,
       count(*) FILTER (WHERE e.unit_price IS NULL OR e.unit_price < 0)::int AS invalid
     FROM quotation_line_items li
     JOIN quotation_line_execution e
       ON e.quotation_code = li.quotation_code AND e.line_number = li.line_number
     WHERE li.quotation_code = $1`,
    [quotationCode]
  );
  const { total, invalid } = result.rows[0];
  if (total < 1) {
    return fail(400, "VALIDATION_ERROR", "At least one line item is required to complete consolidation.");
  }
  if (invalid > 0) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires unitPrice >= 0 (LIN-07) to complete consolidation.");
  }
  return null;
}

module.exports = {
  LINE_ITEMS_FLAT_SELECT,
  loadLineItems,
  fetchLineItemRows,
  validateSalesLineRow,
  validateLineItemsForSubmit,
  validateSalesHeaderForSubmit,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  applyConsolidationLinePatches,
  validateConsolidationLinePrices,
};