const { query } = require("inla-s-db");
const { mapQuotation, mapLineItemSummaryRow, mapExecutorConsolidation } = require("./mappers");
const { quotationCode } = require("../lib/quotationKey");

const LINE_ITEMS_SUMMARY_SQL = `
  SELECT
    li.line_number,
    li.item_name,
    li.quantity,
    li.quantity_unit,
    li.production_volume,
    li.production_volume_unit,
    li.inner_length_mm,
    li.inner_width_mm,
    li.inner_height_mm,
    li.outer_length_mm,
    li.outer_width_mm,
    li.outer_height_mm,
    li.layer_count,
    li.flute_type,
    s.box_category,
    s.box_style,
    ex.unit_price,
    ex.executor_rejected,
    ex.executor_rejection_reason,
    ex.line_remark,
    ex.sales_won,
    ex.sales_actual_unit_price,
    ex.sales_lost_reason,
    r.printing_plate_cost,
    r.die_cost
  FROM quotation_line_items li
  LEFT JOIN quotation_line_items_sales s
    ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
  LEFT JOIN quotation_line_execution ex
    ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
  LEFT JOIN quotation_line_items_rnd r
    ON r.quotation_code = li.quotation_code AND r.line_number = li.line_number
  WHERE li.quotation_code = $1
  ORDER BY li.line_number`;

/** GET `/quotations/{code}` landing — line-items summary plus the consolidation header (price, VAT, terms). */
async function loadQuotationLanding(quotationRow) {
  const qc = quotationCode(quotationRow);
  const [lines, consolidation] = await Promise.all([
    query(LINE_ITEMS_SUMMARY_SQL, [qc]),
    query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [
      quotationRow.current_cycle_id,
    ]),
  ]);
  return {
    quotation: mapQuotation(quotationRow),
    lineItems: lines.rows.map(mapLineItemSummaryRow),
    executorConsolidation: mapExecutorConsolidation(consolidation.rows[0]),
  };
}

module.exports = { loadQuotationLanding, LINE_ITEMS_SUMMARY_SQL };