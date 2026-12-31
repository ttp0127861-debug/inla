const { query } = require("inla-s-db");
const { isSales } = require("../middleware/auth");
const { appendReadScopeWhere } = require("./access");
const { slaStateSql } = require("./taskInbox");
const { QUOTATION_LIST_CUSTOMER_NAME_JOINS } = require("./headerSnapshots");

/** Số dòng tối đa của `details` (RPT-01); `total` luôn là số báo giá cả kỳ. */
const OPERATIONS_DETAILS_LIMIT = 50;
/** Số SKU thất bại mới nhất trong `recentLostOutcomes` (RPT-02). */
const RECENT_LOST_LIMIT = 5;
/**
 * Reporting period anchor, inclusive calendar days, UTC (user decisions 2026-12-08):
 * - RPT-01 operations: `quotations.created_at` (`quotationCreatedAt`).
 * - RPT-02 business: Sales close date = latest `close` event in `quotation_workflow_events` (`quotationClosedAt`).
 * - RPT-03 departments: task `completed_at` only (`taskCompletedAt`), whatever the quotation creation date.
 * - RPT-04 resubmit: cycle `workflow_cycles.submitted_at` (`cycleSubmittedAt`).
 */
const PERIOD_ANCHOR = "quotationCreatedAt";
const BUSINESS_PERIOD_ANCHOR = "quotationClosedAt";
const DEPARTMENTS_PERIOD_ANCHOR = "taskCompletedAt";
const RESUBMIT_PERIOD_ANCHOR = "cycleSubmittedAt";

/** Ngày Sales chốt (`close`, QUO-13) nằm trong kỳ `$1`..`$2`. Báo giá chốt bằng migration `059` có ngày chốt = ngày chạy migration. */
const CLOSED_IN_PERIOD_SQL = `EXISTS (
         SELECT 1 FROM (
           SELECT max(ev.action_at) AS closed_at
           FROM quotation_workflow_events ev
           WHERE ev.quotation_code = q.quotation_code
             AND ev.action_type = 'close'::workflow_action_type_enum
         ) c
         WHERE c.closed_at >= $1::date
           AND c.closed_at < ($2::date + interval '1 day')
       )`;

const DEPARTMENT_LABELS = {
  qa_rnd_review: "QA / R&D",
  executor_consolidation: "Tổng hợp",
  sales_closing: "Sales chốt kết quả",
};

const WORKFLOW_STATUS_ORDER = [
  "draft",
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
  "closed",
  "cancelled",
];

function meta(filters, periodAnchor = PERIOD_ANCHOR) {
  return {
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    periodAnchor,
  };
}

/**
 * `$1`/`$2` are always fromDate/toDate. `anchorOnCreatedAt: false` keeps role scope only, so the caller
 * applies the period to another column (RPT-04: `workflow_cycles.submitted_at`).
 */
function buildQuotationScope(event, filters, { anchorOnCreatedAt = true } = {}) {
  const params = [filters.fromDate, filters.toDate];
  const where = anchorOnCreatedAt
    ? [`q.created_at >= $1::date`, `q.created_at < ($2::date + interval '1 day')`]
    : [];

  appendReadScopeWhere(event, where, params, "q");

  if (filters.department) {
    params.push(filters.department);
    const idx = params.length;
    where.push(
      `EXISTS (
         SELECT 1 FROM quotation_tasks t
         WHERE t.quotation_code = q.quotation_code
           AND t.cycle_id = q.current_cycle_id
           AND t.task_type = $${idx}::task_type_enum
       )`
    );
  }

  return { whereSql: where.length > 0 ? where.join(" AND ") : "true", params };
}

async function getOperationsReport(event, filters) {
  const { whereSql, params } = buildQuotationScope(event, filters);
  const result = await query(
    `SELECT q.workflow_status::text AS workflow_status, count(*)::int AS count
     FROM quotations q
     WHERE ${whereSql}
     GROUP BY q.workflow_status`,
    params
  );

  const counts = new Map(result.rows.map((row) => [row.workflow_status, row.count]));
  const byWorkflowStatus = WORKFLOW_STATUS_ORDER.filter((status) => counts.has(status)).map(
    (workflowStatus) => ({
      workflowStatus,
      count: counts.get(workflowStatus),
    })
  );
  for (const [workflowStatus, count] of counts) {
    if (!WORKFLOW_STATUS_ORDER.includes(workflowStatus)) {
      byWorkflowStatus.push({ workflowStatus, count });
    }
  }

  const total = byWorkflowStatus.reduce((sum, row) => sum + row.count, 0);
  const details = total > 0 ? await getOperationsDetails(whereSql, params) : [];
  return { ...meta(filters), total, byWorkflowStatus, details };
}

/** Bảng chi tiết RPT-01: cùng phạm vi quyền, kỳ và phòng ban với tổng; báo giá mới nhất trước. */
async function getOperationsDetails(whereSql, params) {
  const result = await query(
    `SELECT q.quotation_code, COALESCE(c.name, qci.name) AS customer_name,
            wc.cycle_type::text AS cycle_type, q.workflow_status::text AS workflow_status,
            q.sales_owner_username,
            CASE WHEN q.workflow_status IN ('closed'::workflow_status_enum, 'cancelled'::workflow_status_enum)
                   OR lt.sla_state IS NULL THEN 'normal' ELSE lt.sla_state END AS sla_alert_state
     FROM quotations q
     ${QUOTATION_LIST_CUSTOMER_NAME_JOINS}
     LEFT JOIN workflow_cycles wc ON wc.id = q.current_cycle_id
     LEFT JOIN LATERAL (
       SELECT ${slaStateSql("t")} AS sla_state
       FROM quotation_tasks t
       WHERE t.cycle_id = q.current_cycle_id
         AND t.task_status = 'in_progress'::task_status_enum
         AND t.task_type <> 'sales_draft'::task_type_enum
       ORDER BY CASE ${slaStateSql("t")} WHEN 'overdue' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END
       LIMIT 1
     ) lt ON true
     WHERE ${whereSql}
     ORDER BY q.created_at DESC, q.quotation_code DESC
     LIMIT ${OPERATIONS_DETAILS_LIMIT}`,
    params
  );
  return result.rows.map((row) => ({
    code: row.quotation_code,
    customerName: row.customer_name || "",
    cycleType: row.cycle_type || null,
    workflowStatus: row.workflow_status,
    salesOwnerUsername: row.sales_owner_username,
    slaAlertState: row.sla_alert_state,
  }));
}

async function getBusinessReport(event, filters) {
  const scope = buildQuotationScope(event, filters, { anchorOnCreatedAt: false });
  const params = scope.params;
  const whereSql = `${scope.whereSql} AND ${CLOSED_IN_PERIOD_SQL}`;

  const outcomeResult = await query(
    `SELECT q.business_outcome::text AS business_outcome, count(*)::int AS count
     FROM quotations q
     WHERE ${whereSql}
       AND q.workflow_status = 'closed'::workflow_status_enum
       AND q.business_outcome IN ('won'::business_outcome_enum, 'lost'::business_outcome_enum)
     GROUP BY q.business_outcome`,
    params
  );

  const byOutcome = Object.fromEntries(
    outcomeResult.rows.map((row) => [row.business_outcome, row.count])
  );
  const won = byOutcome.won || 0;
  const lost = byOutcome.lost || 0;
  // QUO-13 (`059`): kết quả chỉ có khi Sales chốt báo giá approved (closed + won/lost); không còn sent_to_customer.
  const sent = won + lost;

  /**
   * Win rate denominator (OQ-RPT-05 pending): won / sent when sent > 0, else null.
   */
  const winRate = sent > 0 ? won / sent : null;

  /**
   * Tỷ lệ thắng theo SKU (user chốt 2026-12-08): mỗi SKU Sales đã chốt (`quotation_line_execution.sales_won`
   * khác NULL) của báo giá closed + won/lost trong phạm vi. Không đếm SKU bị EXECUTOR từ chối (không có kết quả)
   * và báo giá chốt trước `059` (không có kết quả theo SKU).
   */
  const skuResult = await query(
    `SELECT count(*) FILTER (WHERE e.sales_won)::int AS sku_won,
            count(*) FILTER (WHERE NOT e.sales_won)::int AS sku_lost
     FROM quotations q
     JOIN quotation_line_execution e ON e.quotation_code = q.quotation_code
     WHERE ${whereSql}
       AND q.workflow_status = 'closed'::workflow_status_enum
       AND q.business_outcome IN ('won'::business_outcome_enum, 'lost'::business_outcome_enum)
       AND e.executor_rejected = false
       AND e.sales_won IS NOT NULL`,
    params
  );
  const skuWon = skuResult.rows[0]?.sku_won || 0;
  const skuLost = skuResult.rows[0]?.sku_lost || 0;
  const skuSent = skuWon + skuLost;
  const skuWinRate = skuSent > 0 ? skuWon / skuSent : null;

  const lostResult = await query(
    `SELECT q.quotation_code, e.line_number, e.sales_lost_reason, c.closed_at
     FROM quotations q
     JOIN quotation_line_execution e ON e.quotation_code = q.quotation_code
     JOIN LATERAL (
       SELECT max(ev.action_at) AS closed_at
       FROM quotation_workflow_events ev
       WHERE ev.quotation_code = q.quotation_code
         AND ev.action_type = 'close'::workflow_action_type_enum
     ) c ON true
     WHERE ${whereSql}
       AND q.workflow_status = 'closed'::workflow_status_enum
       AND q.business_outcome IN ('won'::business_outcome_enum, 'lost'::business_outcome_enum)
       AND e.executor_rejected = false
       AND e.sales_won = false
     ORDER BY c.closed_at DESC, q.quotation_code DESC, e.line_number
     LIMIT ${RECENT_LOST_LIMIT}`,
    params
  );
  const recentLostOutcomes = lostResult.rows.map((row) => ({
    quotationCode: row.quotation_code,
    lineNumber: row.line_number,
    lostAt: row.closed_at,
    reason: row.sales_lost_reason,
  }));

  return {
    ...meta(filters, BUSINESS_PERIOD_ANCHOR),
    sent,
    won,
    lost,
    winRate,
    skuSent,
    skuWon,
    skuLost,
    skuWinRate,
    recentLostOutcomes,
  };
}

async function getDepartmentsReport(event, filters) {
  // Phòng ban chỉ lọc theo loại task: task đã xong ở vòng trước vẫn tính, dù vòng hiện tại chưa có task loại đó.
  const { whereSql, params } = buildQuotationScope(
    event,
    { ...filters, department: undefined },
    { anchorOnCreatedAt: false }
  );
  const taskParams = [...params];

  let taskTypeSql = "";
  if (filters.department) {
    taskParams.push(filters.department);
    taskTypeSql = `AND t.task_type = $${taskParams.length}::task_type_enum`;
  }

  const result = await query(
    `SELECT
       t.task_type::text AS task_type,
       count(*)::int AS completed_tasks,
       avg(
         CASE
           WHEN t.started_at IS NOT NULL AND t.completed_at IS NOT NULL
             THEN extract(epoch FROM (t.completed_at - t.started_at)) / 3600.0
           ELSE NULL
         END
       )::float8 AS avg_duration_hours,
       avg(t.sla_duration_hours)::float8 AS avg_sla_hours,
       count(*) FILTER (
         WHERE t.sla_deadline_at IS NOT NULL
           AND t.completed_at IS NOT NULL
           AND t.completed_at > t.sla_deadline_at
       )::int AS over_sla_count
     FROM quotation_tasks t
     JOIN quotations q ON q.quotation_code = t.quotation_code
     WHERE ${whereSql}
       AND t.task_status = 'completed'::task_status_enum
       -- Thời gian soạn nháp không tính vào thời gian xử lý (061, user decision 2026-12-08).
       AND t.task_type <> 'sales_draft'::task_type_enum
       -- Task bị đóng do hủy báo giá (completed_at = cancelled_at) không tính là hoàn thành.
       AND t.completed_at IS DISTINCT FROM q.cancelled_at
       AND t.completed_at >= $1::date
       AND t.completed_at < ($2::date + interval '1 day')
       ${taskTypeSql}
     GROUP BY t.task_type
     ORDER BY CASE t.task_type
       WHEN 'qa_rnd_review'::task_type_enum THEN 1
       WHEN 'executor_consolidation'::task_type_enum THEN 3
       WHEN 'sales_closing'::task_type_enum THEN 4
       ELSE 99
     END`,
    taskParams
  );

  const departments = result.rows.map((row) => ({
    taskType: row.task_type,
    departmentLabel: DEPARTMENT_LABELS[row.task_type] || row.task_type,
    avgDurationHours: row.avg_duration_hours,
    avgSlaHours: row.avg_sla_hours,
    completedTasks: row.completed_tasks,
    overSlaCount: row.over_sla_count,
  }));

  return { ...meta(filters, DEPARTMENTS_PERIOD_ANCHOR), departments };
}

async function getResubmitReport(event, filters) {
  const { whereSql, params } = buildQuotationScope(event, filters, { anchorOnCreatedAt: false });

  /** Các vòng gửi trong kỳ (`submitted_at` ∈ [$1, $2]) của báo giá trong phạm vi role. */
  const periodCycles = `scoped AS (
       SELECT q.quotation_code
       FROM quotations q
       WHERE ${whereSql}
     ),
     period_cycles AS (
       SELECT wc.quotation_code, wc.cycle_type, wc.submitted_at
       FROM scoped q
       JOIN workflow_cycles wc ON wc.quotation_code = q.quotation_code
       WHERE wc.submitted_at IS NOT NULL
         AND wc.submitted_at >= $1::date
         AND wc.submitted_at < ($2::date + interval '1 day')
     )`;

  /**
   * Báo giá đã gửi = có ≥ 1 vòng gửi trong kỳ; phải gửi lại = có vòng `re_submit` gửi trong kỳ;
   * số vòng trung bình = số vòng gửi trong kỳ / số báo giá đã gửi (user chốt 2026-12-08: trên mọi báo giá đã gửi).
   */
  const summaryResult = await query(
    `WITH ${periodCycles}
     SELECT
       count(DISTINCT quotation_code)::int AS submitted_quotations,
       count(DISTINCT quotation_code) FILTER (
         WHERE cycle_type = 're_submit'::cycle_type_enum
       )::int AS quotations_with_resubmit,
       CASE
         WHEN count(DISTINCT quotation_code) > 0
           THEN count(*)::float8 / count(DISTINCT quotation_code)
         ELSE NULL
       END AS avg_cycles_per_quotation
     FROM period_cycles`,
    params
  );

  const summary = summaryResult.rows[0] || {
    submitted_quotations: 0,
    quotations_with_resubmit: 0,
    avg_cycles_per_quotation: null,
  };
  const submittedQuotations = summary.submitted_quotations || 0;
  const quotationsWithResubmit = summary.quotations_with_resubmit || 0;
  const avgResubmitRate =
    submittedQuotations > 0 ? quotationsWithResubmit / submittedQuotations : null;

  const seriesResult = await query(
    `WITH ${periodCycles},
     months AS (
       SELECT
         to_char(date_trunc('month', submitted_at), 'YYYY-MM') AS month,
         count(DISTINCT quotation_code)::int AS submitted_quotations,
         count(DISTINCT quotation_code) FILTER (
           WHERE cycle_type = 're_submit'::cycle_type_enum
         )::int AS quotations_with_resubmit
       FROM period_cycles
       GROUP BY 1
       ORDER BY 1
     )
     SELECT
       month,
       submitted_quotations,
       quotations_with_resubmit,
       CASE
         WHEN submitted_quotations > 0
           THEN quotations_with_resubmit::float8 / submitted_quotations
         ELSE NULL
       END AS resubmit_rate
     FROM months`,
    params
  );

  const monthlySeries = seriesResult.rows.map((row) => ({
    month: row.month,
    submittedQuotations: row.submitted_quotations,
    quotationsWithResubmit: row.quotations_with_resubmit,
    resubmitRate: row.resubmit_rate,
  }));

  return {
    ...meta(filters, RESUBMIT_PERIOD_ANCHOR),
    avgResubmitRate,
    avgCyclesPerQuotation: summary.avg_cycles_per_quotation,
    submittedQuotations,
    quotationsWithResubmit,
    monthlySeries,
  };
}

module.exports = {
  PERIOD_ANCHOR,
  BUSINESS_PERIOD_ANCHOR,
  DEPARTMENTS_PERIOD_ANCHOR,
  RESUBMIT_PERIOD_ANCHOR,
  getOperationsReport,
  getBusinessReport,
  getDepartmentsReport,
  getResubmitReport,
};
