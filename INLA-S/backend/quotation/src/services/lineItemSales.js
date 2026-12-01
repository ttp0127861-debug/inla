const { query } = require("inla-s-db");
const { mapLineItemSalesRow } = require("./mappers");

const SALES_ROW_SQL = `
  SELECT *
  FROM quotation_line_items_sales
  WHERE quotation_code = $1 AND line_number = $2`;

const LINE_EXISTS_SQL = `
  SELECT 1
  FROM quotation_line_items
  WHERE quotation_code = $1 AND line_number = $2
  LIMIT 1`;

async function lineItemExists(quotationCode, lineNumber) {
  const result = await query(LINE_EXISTS_SQL, [quotationCode, lineNumber]);
  return result.rows.length > 0;
}

async function loadLineItemSales(quotationCode, lineNumber) {
  const result = await query(SALES_ROW_SQL, [quotationCode, lineNumber]);
  return mapLineItemSalesRow(result.rows[0], lineNumber);
}

module.exports = { loadLineItemSales, lineItemExists, SALES_ROW_SQL, LINE_EXISTS_SQL };