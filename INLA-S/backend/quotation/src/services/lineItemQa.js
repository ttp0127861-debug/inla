const { query, runWithRequestContext } = require("inla-s-db");
const { mapLineItemQaRow } = require("./mappers");
const { qaLineUpdateAssignments, qaLineUpdateParams } = require("./qaLineColumns");
const { LINE_EXISTS_SQL, lineItemExists } = require("./lineItemSales");

const QA_ROW_SQL = `
  SELECT *
  FROM quotation_line_items_qa
  WHERE quotation_code = $1 AND line_number = $2`;

async function loadLineItemQa(quotationCode, lineNumber) {
  const result = await query(QA_ROW_SQL, [quotationCode, lineNumber]);
  return mapLineItemQaRow(result.rows[0], lineNumber);
}

const LINE_LAYER_COUNT_SQL = `
  SELECT layer_count
  FROM quotation_line_items
  WHERE quotation_code = $1 AND line_number = $2`;

/** `undefined` khi dòng không tồn tại; ngược lại `layer_count` (N) của dòng Sales, có thể `null`. */
async function loadLineLayerCount(quotationCode, lineNumber) {
  const result = await query(LINE_LAYER_COUNT_SQL, [quotationCode, lineNumber]);
  if (!result.rows.length) return undefined;
  const value = result.rows[0].layer_count;
  return value == null ? null : Number(value);
}

async function updateLineItemQa(event, quotationCode, lineNumber, line) {
  const { setSql } = qaLineUpdateAssignments(3);
  await runWithRequestContext(event, (txn) =>
    txn.query(
      `UPDATE quotation_line_items_qa SET
           ${setSql},
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2`,
      [quotationCode, lineNumber, ...qaLineUpdateParams(line)]
    )
  );
}

module.exports = {
  loadLineItemQa,
  updateLineItemQa,
  loadLineLayerCount,
  lineItemExists,
  LINE_EXISTS_SQL,
  QA_ROW_SQL,
};