const { query } = require("inla-s-db");
const { mapQuotation, mapLineItemSummaryRow } = require("./mappers");
const { quotationCode } = require("../lib/quotationKey");

const LINE_ITEMS_SUMMARY_SQL = `
  SELECT
    line_number,
    code,
    item_name,
    quantity,
    quantity_unit,
    production_volume,
    production_volume_unit,
    inner_length_mm,
    inner_width_mm,
    inner_height_mm,
    outer_length_mm,
    outer_width_mm,
    outer_height_mm,
    layer_count,
    flute_type
  FROM quotation_line_items
  WHERE quotation_code = $1
  ORDER BY line_number`;

/** GET `/quotations/{code}` landing — exactly one line-items query (header row loaded in access). */
async function loadQuotationLanding(quotationRow) {
  const qc = quotationCode(quotationRow);
  const lines = await query(LINE_ITEMS_SUMMARY_SQL, [qc]);
  return {
    quotation: mapQuotation(quotationRow),
    lineItems: lines.rows.map(mapLineItemSummaryRow),
  };
}

module.exports = { loadQuotationLanding, LINE_ITEMS_SUMMARY_SQL };