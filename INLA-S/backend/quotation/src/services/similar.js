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
  const sales = await query(`SELECT * FROM quotation_sales_data WHERE workflow_cycle_id = $1`, [
    row.current_cycle_id,
  ]);
  const s = sales.rows[0];
  if (!s?.box_type) return { quotations: [] };

  const params = [row.quotation_code ?? row.code, s.box_type, s.material || ""];
  const where = scopedWhere(
    event,
    ["q.quotation_code <> $1", "sd.box_type = $2", "($3::text = '' OR sd.material = $3)"],
    params
  );
  const result = await query(
    `${SELECT_QUOTATION}
     JOIN quotation_sales_data sd ON sd.workflow_cycle_id = q.current_cycle_id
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
