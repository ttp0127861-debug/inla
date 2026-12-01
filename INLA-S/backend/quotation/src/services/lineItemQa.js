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
  lineItemExists,
  LINE_EXISTS_SQL,
  QA_ROW_SQL,
};