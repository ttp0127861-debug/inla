const { query, runWithRequestContext } = require("inla-s-db");
const { mapLineItemRndRow } = require("./mappers");
const { rndLineUpdateAssignments, rndLineUpdateParams } = require("./rndLineColumns");
const { lineItemExists } = require("./lineItemSales");

const RND_ROW_SQL = `
  SELECT *
  FROM quotation_line_items_rnd
  WHERE quotation_code = $1 AND line_number = $2`;

async function loadLineItemRnd(quotationCode, lineNumber) {
  const result = await query(RND_ROW_SQL, [quotationCode, lineNumber]);
  return mapLineItemRndRow(result.rows[0], lineNumber);
}

async function updateLineItemRnd(event, quotationCode, lineNumber, line) {
  const { setSql } = rndLineUpdateAssignments(3);
  await runWithRequestContext(event, (txn) =>
    txn.query(
      `UPDATE quotation_line_items_rnd SET
           ${setSql},
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2`,
      [quotationCode, lineNumber, ...rndLineUpdateParams(line)]
    )
  );
}

module.exports = {
  loadLineItemRnd,
  updateLineItemRnd,
  lineItemExists,
  RND_ROW_SQL,
};