const { query } = require("inla-s-db");
const {
  mapQuotation,
  mapCycle,
  mapSalesData,
  mapDevelopmentMinutes,
  mapExecutorIntake,
  mapExecutorConsolidation,
  mapDirectorData,
  mapTask,
  mapCustomerSnapshot,
} = require("./mappers");
const { computeSlaAlertState } = require("./sla");
const { loadLineItems } = require("./lineItems");
const { quotationCode } = require("../lib/quotationKey");

const DIRECTOR_LINE_SELECT = `
  SELECT
    d.line_number,
    d.director_decision,
    d.approval_note,
    d.rejection_reason,
    d.decision_at
  FROM quotation_line_director d
  WHERE d.quotation_code = $1
  ORDER BY d.line_number`;

async function loadCyclePayloads(cycleId, qc) {
  const [sales, minutes, intake, consolidation, directorLines] = await Promise.all([
      query(`SELECT * FROM quotation_sales_data WHERE workflow_cycle_id = $1`, [cycleId]),
      query(`SELECT * FROM quotation_development_minutes WHERE workflow_cycle_id = $1`, [cycleId]),
      query(`SELECT * FROM quotation_executor_intake WHERE workflow_cycle_id = $1`, [cycleId]),
      query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [cycleId]),
      query(DIRECTOR_LINE_SELECT, [qc]),
    ]);
  return {
    salesData: mapSalesData(sales.rows[0]),
    developmentMinutes: mapDevelopmentMinutes(minutes.rows[0]),
    executorIntake: mapExecutorIntake(intake.rows[0]),
    executorConsolidation: mapExecutorConsolidation(consolidation.rows[0]),
    directorData: mapDirectorData(directorLines.rows),
  };
}

/**
 * Snapshot khách + liên hệ chụp lúc submit (`quotation_customer_snapshot`, `quotation_contact_snapshot`) theo
 * `customer_snapshot_id` / `contact_snapshot_id` của báo giá. Nháp chưa có snapshot → null.
 */
async function loadCustomerSnapshot(row) {
  if (!row.customer_snapshot_id) return null;
  const result = await query(
    `SELECT
       cs.customer_type,
       cs.code AS customer_code,
       cs.name AS customer_name,
       cs.tax_id,
       cs.phone,
       cs.email,
       cs.address_line,
       cs.province,
       ct.source_contact_id AS contact_id,
       ct.full_name AS contact_full_name,
       ct.email AS contact_email,
       ct.phone AS contact_phone,
       ct.job_title AS contact_job_title,
       cs.captured_at AS created_at
     FROM quotation_customer_snapshot cs
     LEFT JOIN quotation_contact_snapshot ct ON ct.id = $2
     WHERE cs.id = $1`,
    [row.customer_snapshot_id, row.contact_snapshot_id ?? null]
  );
  return mapCustomerSnapshot(result.rows[0]);
}

async function loadTasks(cycleId) {
  const result = await query(
    `SELECT * FROM quotation_tasks WHERE cycle_id = $1 ORDER BY task_type`,
    [cycleId]
  );
  return result.rows.map((row) => {
    const task = mapTask(row);
    task.slaAlertState = computeSlaAlertState(
      row.sla_started_at,
      row.sla_deadline_at,
      row.sla_completed_at
    );
    return task;
  });
}

async function buildQuotationDetail(row) {
  const quotation = mapQuotation(row);
  const qc = quotationCode(row);
  let currentCycle = null;
  let payloads = {};
  let tasks = [];
  let lineItems = [];
  const customerSnapshot = await loadCustomerSnapshot(row);
  if (row.current_cycle_id) {
    const cycleResult = await query(`SELECT * FROM workflow_cycles WHERE id = $1`, [row.current_cycle_id]);
    currentCycle = mapCycle(cycleResult.rows[0]);
    payloads = await loadCyclePayloads(row.current_cycle_id, qc);
    tasks = await loadTasks(row.current_cycle_id);
    lineItems = await loadLineItems(qc);
  }
  return { quotation, currentCycle, ...payloads, customerSnapshot, lineItems, tasks };
}

module.exports = { buildQuotationDetail, loadCyclePayloads, loadCustomerSnapshot, loadTasks };