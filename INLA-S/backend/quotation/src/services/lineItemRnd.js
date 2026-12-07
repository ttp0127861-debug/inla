const { query } = require("inla-s-db");
const { mapLineItemRndRow } = require("./mappers");
const { mapPrintPlatesFromDb } = require("./rndLineColumns");
const { lineItemExists } = require("./lineItemSales");

const RND_ROW_SQL = `
  SELECT *
  FROM quotation_line_items_rnd
  WHERE quotation_code = $1 AND line_number = $2`;

const RND_PLATES_SQL = `
  SELECT plate_no, color_system, formula_composition, quota, trame, anilox
  FROM quotation_line_items_rnd_print_plates
  WHERE quotation_code = $1 AND line_number = $2
  ORDER BY plate_no`;

/** GET `…/line-items/{lineNumber}/rnd`: cột `quotation_line_items_rnd` + 7 bảng in P1–P7 (`printPlates`). */
async function loadLineItemRnd(quotationCode, lineNumber) {
  const [row, plates] = await Promise.all([
    query(RND_ROW_SQL, [quotationCode, lineNumber]),
    query(RND_PLATES_SQL, [quotationCode, lineNumber]),
  ]);
  return { ...mapLineItemRndRow(row.rows[0], lineNumber), printPlates: mapPrintPlatesFromDb(plates.rows) };
}

module.exports = {
  loadLineItemRnd,
  lineItemExists,
  RND_ROW_SQL,
  RND_PLATES_SQL,
};
