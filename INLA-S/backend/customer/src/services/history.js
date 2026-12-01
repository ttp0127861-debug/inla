const { query } = require("inla-s-db");
const { mapCustomerSnapshot } = require("./mappers");

async function listHistory(customerId, pagination) {
  const countResult = await query(
    `SELECT count(*)::int AS total FROM customers_snapshot WHERE customer_id = $1`,
    [customerId]
  );
  const total = countResult.rows[0].total;

  const snapshots = await query(
    `SELECT * FROM customers_snapshot
     WHERE customer_id = $1
     ORDER BY version DESC
     LIMIT $2 OFFSET $3`,
    [customerId, pagination.pageSize, pagination.offset]
  );

  if (snapshots.rows.length === 0) {
    return {
      snapshots: [],
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    };
  }

  const versions = snapshots.rows.map((row) => row.version);
  const contacts = await query(
    `SELECT * FROM customers_snapshot_contacts
     WHERE customer_id = $1 AND customer_version = ANY($2::numeric[])
     ORDER BY customer_version DESC, is_primary DESC, full_name ASC`,
    [customerId, versions]
  );

  const contactsByVersion = new Map();
  for (const row of contacts.rows) {
    const key = String(row.customer_version);
    if (!contactsByVersion.has(key)) contactsByVersion.set(key, []);
    contactsByVersion.get(key).push(row);
  }

  return {
    snapshots: snapshots.rows.map((row) =>
      mapCustomerSnapshot(row, contactsByVersion.get(String(row.version)) || [])
    ),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total,
  };
}

module.exports = { listHistory };