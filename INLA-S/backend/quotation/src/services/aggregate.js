const { query } = require("inla-s-db");
const {
  mapQuotation,
  mapCycle,
  mapSalesData,
  mapExecutorConsolidation,
  mapTask,
  mapCustomerSnapshot,
  mapLineItem,
} = require("./mappers");
const { computeSlaAlertState } = require("./sla");
const { fetchLineItemRows } = require("./lineItems");
const { isCarriedFromPreviousCycle, loadPreviousCycleResult } = require("./previousCycle");
const { quotationCode } = require("../lib/quotationKey");

async function loadCyclePayloads(cycleId) {
  const [sales, consolidation] = await Promise.all([
      query(`SELECT * FROM quotation_sales_data WHERE workflow_cycle_id = $1`, [cycleId]),
      query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [cycleId]),
    ]);
  return {
    salesData: mapSalesData(sales.rows[0]),
    executorConsolidation: mapExecutorConsolidation(consolidation.rows[0]),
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

/** `cancelled`: báo giá đã hủy → mọi task `normal`, kể cả task còn mở của dữ liệu hủy trước đây. */
function mapSlaTask(row, cancelled) {
  const task = mapTask(row);
  task.slaAlertState = cancelled
    ? "normal"
    : computeSlaAlertState(row.sla_started_at, row.sla_deadline_at, row.sla_completed_at);
  return task;
}

async function loadTasks(cycleId, { cancelled = false } = {}) {
  const result = await query(
    `SELECT * FROM quotation_tasks WHERE cycle_id = $1 ORDER BY task_type`,
    [cycleId]
  );
  return result.rows.map((row) => mapSlaTask(row, cancelled));
}

/** Task của mọi vòng kèm `cycleNumber`, cho «Lịch sử SLA». */
async function loadTaskHistory(qc, { cancelled = false } = {}) {
  const result = await query(
    `SELECT t.*, wc.cycle_number
     FROM quotation_tasks t
     JOIN workflow_cycles wc ON wc.id = t.cycle_id
     WHERE t.quotation_code = $1
     ORDER BY wc.cycle_number, t.task_type`,
    [qc]
  );
  return result.rows.map((row) => ({ ...mapSlaTask(row, cancelled), cycleNumber: row.cycle_number }));
}

async function buildQuotationDetail(row) {
  const quotation = mapQuotation(row);
  const qc = quotationCode(row);
  let currentCycle = null;
  let payloads = {};
  let tasks = [];
  let taskHistory = [];
  let lineItems = [];
  let previousCycleResult = null;
  const customerSnapshot = await loadCustomerSnapshot(row);
  if (row.current_cycle_id) {
    const cycleResult = await query(`SELECT * FROM workflow_cycles WHERE id = $1`, [row.current_cycle_id]);
    const cycleRow = cycleResult.rows[0];
    currentCycle = mapCycle(cycleRow);
    payloads = await loadCyclePayloads(row.current_cycle_id);
    const cancelled = row.workflow_status === "cancelled";
    tasks = await loadTasks(row.current_cycle_id, { cancelled });
    taskHistory = await loadTaskHistory(qc, { cancelled });
    // Gửi lại (2026-12-09): SKU tạo trước chu kỳ `re_submit` = mang từ vòng trước.
    lineItems = (await fetchLineItemRows(qc)).map((lineRow) => ({
      ...mapLineItem(lineRow),
      carriedFromPreviousCycle: isCarriedFromPreviousCycle(lineRow.created_at, cycleRow),
    }));
    previousCycleResult = await loadPreviousCycleResult(qc, cycleRow);
  }
  return { quotation, currentCycle, ...payloads, customerSnapshot, lineItems, tasks, taskHistory, previousCycleResult };
}

module.exports = { buildQuotationDetail, loadCyclePayloads, loadCustomerSnapshot, loadTasks, loadTaskHistory };