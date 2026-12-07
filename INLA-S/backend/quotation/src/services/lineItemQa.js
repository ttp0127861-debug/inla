const { query } = require("inla-s-db");
const { mapLineItemQaRow } = require("./mappers");
const { LINE_EXISTS_SQL, lineItemExists } = require("./lineItemSales");

const QA_ROW_SQL = `
  SELECT *
  FROM quotation_line_items_qa
  WHERE quotation_code = $1 AND line_number = $2`;

async function loadLineItemQa(quotationCode, lineNumber) {
  const result = await query(QA_ROW_SQL, [quotationCode, lineNumber]);
  return mapLineItemQaRow(result.rows[0], lineNumber);
}

module.exports = {
  loadLineItemQa,
  lineItemExists,
  LINE_EXISTS_SQL,
  QA_ROW_SQL,
};