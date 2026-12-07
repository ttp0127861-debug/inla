const { query } = require("inla-s-db");
const { mapLineItemRndRow, mapAttachment } = require("./mappers");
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

const RND_ATTACHMENTS_SQL = `
  SELECT *
  FROM quotation_attachments
  WHERE quotation_code = $1 AND line_number = $2
    AND section = 'rnd'::attachment_section_enum AND deleted_at IS NULL
  ORDER BY uploaded_at DESC, attachment ASC`;

/** File `rnd` đang sống của một dòng, giống `attachments` trong GET `…/sales`. */
async function loadLineItemRndAttachments(quotationCode, lineNumber) {
  const result = await query(RND_ATTACHMENTS_SQL, [quotationCode, lineNumber]);
  return result.rows.map(mapAttachment);
}

module.exports = {
  loadLineItemRnd,
  loadLineItemRndAttachments,
  RND_ATTACHMENTS_SQL,
  lineItemExists,
  RND_ROW_SQL,
  RND_PLATES_SQL,
};
