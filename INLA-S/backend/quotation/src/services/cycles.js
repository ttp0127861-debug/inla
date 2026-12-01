const { query } = require("inla-s-db");

const EMPTY_PAYLOAD_INSERTS = [
  (txn, cycleId, quotationId) =>
    txn.query(
      `INSERT INTO quotation_development_minutes (workflow_cycle_id, quotation_code) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [cycleId, quotationId]
    ),
  (txn, cycleId, quotationId) =>
    txn.query(
      `INSERT INTO quotation_executor_intake (workflow_cycle_id, quotation_code) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [cycleId, quotationId]
    ),
  (txn, cycleId, quotationId) =>
    txn.query(
      `INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [cycleId, quotationId]
    ),
  (txn, cycleId, quotationId) =>
    txn.query(
      `INSERT INTO quotation_accounting_data (workflow_cycle_id, quotation_code) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [cycleId, quotationId]
    ),
];

function insertEmptyRolePayloads(txn, cycleId, quotationId) {
  return EMPTY_PAYLOAD_INSERTS.map((fn) => fn(txn, cycleId, quotationId));
}

async function nextCycleNumber(quotationId) {
  const result = await query(
    `SELECT COALESCE(max(cycle_number), 0) + 1 AS n FROM workflow_cycles WHERE quotation_code = $1`,
    [quotationId]
  );
  return result.rows[0].n;
}

async function loadCycle(cycleId) {
  const result = await query(`SELECT * FROM workflow_cycles WHERE id = $1`, [cycleId]);
  return result.rows[0] || null;
}

/** Line qa/rnd/director are per quotation (032); created with line insert — no-op CTE for SQL glue. */
function lineChildInsertCtes() {
  return `ins_line_children AS (SELECT 1 AS noop)`;
}

module.exports = {
  insertEmptyRolePayloads,
  nextCycleNumber,
  loadCycle,
  lineChildInsertCtes,
};