const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { mapLineItem } = require("./mappers");
const {
  lineInsertWithChildCteSql,
  lineInsertBindParams,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  LINE_ITEMS_FLAT_SELECT,
} = require("./lineItemBm02");
const {
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
} = require("./bm02LineLiterals");
const {
  dimensionTripletFull,
  dimensionTripletPartial,
  outerAtLeastTwo,
  effectiveInnerDimensions,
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
  if (row.quantity == null || Number(row.quantity) < 1) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires quantity >= 1 (LIN-08).");
  }

  const inner = effectiveInnerDimensions(row);
  if (dimensionTripletPartial(inner.l, inner.w, inner.h)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires a full inner dimension set (LIN-04i…06i).");
  }
  if (
    dimensionTripletPartial(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm) &&
    !outerAtLeastTwo(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm)
  ) {
    return fail(400, "VALIDATION_ERROR", "Outer dimensions require at least two sides > 0 (LIN-04o…06o).");
  }

  const innerFull = dimensionTripletFull(inner.l, inner.w, inner.h);
  const outerTwo = outerAtLeastTwo(
    row.outer_length_mm,
    row.outer_width_mm,
    row.outer_height_mm
  );
  if (!innerFull && !outerTwo) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "Each line item requires a full inner dimension set or at least two outer sides > 0."
    );
  }

  if (!nonEmptyText(row.box_category)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires boxCategory.");
  }
  if (!nonEmptyText(row.box_style)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires boxStyle.");
  }
  if (!nonEmptyText(row.paper_structure_note)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires paperStructureNote.");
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
  if (!nonEmptyText(row.delivery_location)) {
    return fail(400, "VALIDATION_ERROR", "Each line item requires deliveryLocation (LIN-14).");
  }

  if (row.pallet_stack_strapped === true && row.pallet_stack_unstrapped === true) {
    return fail(400, "VALIDATION_ERROR", "Pallet stack strapped and unstrapped cannot both be true.");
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

const LINE_CHILD_DELETE_TABLES = [
  "quotation_line_items_rnd_print_plates",
  "quotation_line_items_qa",
  "quotation_line_items_rnd",
  "quotation_line_items_sales",
  "quotation_line_director",
  "quotation_line_execution",
  "quotation_line_sales_package_spec",
  "quotation_line_sales_manufactural_spec",
  "quotation_line_sales_technical_spec",
  "quotation_line_sales_product_spec",
];

function lineItemDeleteStatements(txn, quotationCode) {
  const stmts = LINE_CHILD_DELETE_TABLES.map((table) =>
    txn.query(`DELETE FROM ${table} WHERE quotation_code = $1`, [quotationCode])
  );
  stmts.push(txn.query(`DELETE FROM quotation_line_items WHERE quotation_code = $1`, [quotationCode]));
  return stmts;
}

function lineItemReplaceStatements(txn, quotationCode, lines) {
  const stmts = lineItemDeleteStatements(txn, quotationCode);
  for (const line of lines) {
    stmts.push(
      txn.query(lineInsertWithChildCteSql(), [quotationCode, ...lineInsertBindParams(line)])
    );
  }
  return stmts;
}

async function replaceLineItems(event, quotationCode, lines) {
  await runWithRequestContext(event, (txn) => lineItemReplaceStatements(txn, quotationCode, lines));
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
  lineItemReplaceStatements,
  replaceLineItems,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  applyConsolidationLinePatches,
  validateConsolidationLinePrices,
};