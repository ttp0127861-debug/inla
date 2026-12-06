const { query } = require("inla-s-db");
const { mapQuotation } = require("./mappers");
const { SELECT_QUOTATION } = require("./access");

async function similarByProduct(row) {
  const sales = await query(`SELECT * FROM quotation_sales_data WHERE workflow_cycle_id = $1`, [
    row.current_cycle_id,
  ]);
  const s = sales.rows[0];
  if (!s?.box_type) return { quotations: [] };

  const result = await query(
    `${SELECT_QUOTATION}
     JOIN quotation_sales_data sd ON sd.workflow_cycle_id = q.current_cycle_id
     WHERE q.quotation_code <> $1 AND q.workflow_status <> 'draft'::workflow_status_enum AND sd.box_type = $2 AND ($3::text = '' OR sd.material = $3)
     ORDER BY q.created_at DESC LIMIT 5`,
    [row.quotation_code ?? row.code, s.box_type, s.material || ""]
  );
  return { quotations: result.rows.map(mapQuotation) };
}

async function similarByCustomer(row) {
  let customerId = row.customer_id;
  if (!customerId && row.customer_snapshot_id) {
    const snap = await query(`SELECT source_customer_id FROM quotation_customer_images WHERE id = $1`, [
      row.customer_snapshot_id,
    ]);
    customerId = snap.rows[0]?.source_customer_id;
  }
  if (!customerId) return { quotations: [] };

  const result = await query(
    `${SELECT_QUOTATION} WHERE COALESCE(q.customer_id, qci.source_customer_id) = $1 AND q.quotation_code <> $2
       AND q.workflow_status <> 'draft'::workflow_status_enum
     ORDER BY q.created_at DESC LIMIT 5`,
    [customerId, row.quotation_code ?? row.code]
  );
  return { quotations: result.rows.map(mapQuotation) };
}

module.exports = { similarByProduct, similarByCustomer };
