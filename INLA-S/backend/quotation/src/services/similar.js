const { query } = require("inla-s-db");
const { mapQuotation } = require("./mappers");
const { SELECT_QUOTATION, appendReadScopeWhere } = require("./access");

const NOT_DRAFT = "q.workflow_status <> 'draft'::workflow_status_enum";

/** Base conditions + read scope of the caller + never drafts. Unknown roles match nothing. */
function scopedWhere(event, base, params) {
  const where = [...base, NOT_DRAFT];
  appendReadScopeWhere(event, where, params, "q");
  return where.join(" AND ");
}

async function similarByProduct(event, row) {
  const code = row.quotation_code ?? row.code;
  const lines = await query(
    `SELECT DISTINCT s.box_category
       FROM quotation_line_items_sales s
      WHERE s.quotation_code = $1 AND COALESCE(btrim(s.box_category), '') <> ''`,
    [code]
  );
  const categories = lines.rows.map((r) => r.box_category);
  if (!categories.length) return { quotations: [] };

  const params = [code, categories];
  const where = scopedWhere(
    event,
    [
      "q.quotation_code <> $1",
      `EXISTS (SELECT 1 FROM quotation_line_items_sales ls
               WHERE ls.quotation_code = q.quotation_code AND ls.box_category = ANY($2::text[]))`,
    ],
    params
  );
  const result = await query(
    `${SELECT_QUOTATION}
     WHERE ${where}
     ORDER BY q.created_at DESC LIMIT 5`,
    params
  );
  return { quotations: result.rows.map(mapQuotation) };
}

async function similarByCustomer(event, row) {
  let customerId = row.customer_id;
  if (!customerId && row.customer_snapshot_id) {
    const snap = await query(`SELECT source_customer_id FROM quotation_customer_snapshot WHERE id = $1`, [
      row.customer_snapshot_id,
    ]);
    customerId = snap.rows[0]?.source_customer_id;
  }
  if (!customerId) return { quotations: [] };

  const params = [customerId, row.quotation_code ?? row.code];
  const where = scopedWhere(
    event,
    ["COALESCE(q.customer_id, qci.source_customer_id) = $1", "q.quotation_code <> $2"],
    params
  );
  const result = await query(
    `${SELECT_QUOTATION} WHERE ${where}
     ORDER BY q.created_at DESC LIMIT 5`,
    params
  );
  return { quotations: result.rows.map(mapQuotation) };
}

module.exports = { similarByProduct, similarByCustomer };
