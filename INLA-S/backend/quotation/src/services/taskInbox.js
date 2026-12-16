const { query } = require("inla-s-db");
const { getPrincipal } = require("../middleware/auth");
const { mapQuotation, mapTask } = require("./mappers");
const { QUOTATION_HEADER_JOINS } = require("./headerSnapshots");

/**
 * `GET /tasks` theo role (user decision 2026-12-08).
 *
 * Role có việc (`mode: "tasks"`): mỗi dòng là một task **đang mở** của vòng hiện tại, task phải khớp trạng thái
 * báo giá.
 * - SALES: báo giá mình own; `draft` + `sales_draft` (`061`, không SLA), `approved` / `rejected` + `sales_closing`.
 * - QA, R&D: `qa_rnd_review` + task chung `qa_rnd_review`.
 * - EXECUTOR: `executor_consolidation` + task `executor_consolidation`.
 *
 * Role chỉ đọc (`mode: "quotations"`, ACCOUNTING, DIRECTOR, ADMIN): mỗi **báo giá** một dòng, mọi trạng thái trừ
 * `draft`, kèm task mới nhất của vòng hiện tại (kể cả đã `completed`; không có task → `task: null`).
 * Báo giá `closed` / `cancelled` luôn `normal`.
 *
 * Role khác: danh sách rỗng.
 * Thứ tự: overdue → warning → normal, rồi `slaDeadlineAt` tăng dần (NULL cuối), rồi báo giá mới tạo trước.
 */
const TASK_SCOPES = {
  SALES: {
    taskTypes: ["sales_draft", "sales_closing"],
    workflowStatuses: ["draft", "approved", "rejected"],
    ownerOnly: true,
  },
  QA: { taskTypes: ["qa_rnd_review"], workflowStatuses: ["qa_rnd_review"], ownerOnly: false },
  "R&D": { taskTypes: ["qa_rnd_review"], workflowStatuses: ["qa_rnd_review"], ownerOnly: false },
  EXECUTOR: {
    taskTypes: ["executor_consolidation"],
    workflowStatuses: ["executor_consolidation"],
    ownerOnly: false,
  },
};

/** Role chỉ đọc: xem mọi báo giá trừ nháp, mỗi báo giá một dòng. */
const QUOTATION_READER_ROLES = new Set(["ACCOUNTING", "DIRECTOR", "ADMIN"]);

/** Trạng thái báo giá đã kết thúc: SLA không còn ý nghĩa, luôn `normal`. */
const ENDED_WORKFLOW = ["closed", "cancelled"];

/**
 * Quyền là HỢP các nhóm (AGENTS.md, 2026-12-09). Có ít nhất một nhóm có việc → `mode: "tasks"`;
 * một nhóm → giữ nguyên dạng cũ; nhiều nhóm → thêm `branches` (mỗi nhóm một bộ điều kiện, nối bằng OR).
 * Không nhóm nào có việc: nhóm đọc (ACCOUNTING, DIRECTOR, ADMIN) → `quotations`.
 */
function inboxScope(event) {
  const { role, groups } = getPrincipal(event);
  const names = [...new Set([...(groups || []), role].filter(Boolean))];
  const branches = [];
  const seen = new Set();
  for (const name of names) {
    if (!Object.prototype.hasOwnProperty.call(TASK_SCOPES, name)) continue;
    const s = TASK_SCOPES[name];
    const key = JSON.stringify([s.taskTypes, s.workflowStatuses, s.ownerOnly]);
    if (seen.has(key)) continue;
    seen.add(key);
    branches.push(s);
  }
  if (branches.length === 1) return { mode: "tasks", ...branches[0] };
  if (branches.length > 1) {
    return {
      mode: "tasks",
      taskTypes: [...new Set(branches.flatMap((s) => s.taskTypes))],
      workflowStatuses: [...new Set(branches.flatMap((s) => s.workflowStatuses))],
      ownerOnly: branches.every((s) => s.ownerOnly),
      branches: branches.map((s) => ({ ...s })),
    };
  }
  if (names.some((n) => QUOTATION_READER_ROLES.has(n))) return { mode: "quotations" };
  return { mode: "none" };
}

/** Loại task của role có việc; role chỉ đọc / role lạ → `[]`. */
function inboxTaskTypes(event) {
  const scope = inboxScope(event);
  return scope.mode === "tasks" ? scope.taskTypes : [];
}

function slaStateSql(alias) {
  return `
  CASE
    WHEN ${alias}.task_status = 'completed'::task_status_enum THEN 'normal'::text
    WHEN ${alias}.sla_deadline_at IS NULL THEN 'normal'::text
    WHEN now() > ${alias}.sla_deadline_at THEN 'overdue'::text
    WHEN ${alias}.sla_started_at IS NOT NULL
      AND extract(epoch FROM (now() - ${alias}.sla_started_at))
          >= extract(epoch FROM (${alias}.sla_deadline_at - ${alias}.sla_started_at)) * 0.5
      THEN 'warning'::text
    ELSE 'normal'::text
  END`;
}

/** Task phải khớp trạng thái báo giá (cùng luật với completeTask). */
const STAGE_MATCH_SQL = `
  CASE t.task_type
    WHEN 'sales_draft'::task_type_enum THEN q.workflow_status = 'draft'::workflow_status_enum
    WHEN 'qa_rnd_review'::task_type_enum THEN q.workflow_status = 'qa_rnd_review'::workflow_status_enum
    WHEN 'executor_consolidation'::task_type_enum THEN q.workflow_status = 'executor_consolidation'::workflow_status_enum
    WHEN 'sales_closing'::task_type_enum
      THEN q.workflow_status IN ('approved'::workflow_status_enum, 'rejected'::workflow_status_enum)
    ELSE false
  END
`;

/** Bước trong một vòng đi theo thứ tự này: task «mới nhất» là task có hạng cao nhất. */
const TASK_STAGE_RANK_SQL = `
  CASE t.task_type
    WHEN 'sales_closing'::task_type_enum THEN 3
    WHEN 'executor_consolidation'::task_type_enum THEN 2
    WHEN 'qa_rnd_review'::task_type_enum THEN 1
    ELSE 0
  END
`;

const QUOTATION_COLUMNS = `
        q.quotation_code AS q_code,
        q.sales_owner_username,
        q.customer_id,
        q.contact_id,
        q.customer_snapshot_id,
        q.contact_snapshot_id,
        q.cloned_from_snapshot_id,
        q.workflow_status,
        q.business_outcome,
        q.current_cycle_id,
        q.created_at,
        q.created_by,
        q.cancelled_at,
        q.cancelled_by,
        COALESCE(c.code, qci.code) AS customer_code,
        COALESCE(c.name, qci.name) AS customer_name,
        wc.cycle_number,
        wc.cycle_type`;

const TASK_COLUMNS = `
        t.id AS task_id,
        t.quotation_code,
        t.cycle_id,
        t.task_type,
        t.task_status,
        t.started_at,
        t.completed_at,
        t.sla_started_at,
        t.sla_deadline_at,
        t.sla_completed_at,
        t.sla_duration_hours`;

const ORDER_SQL = `
     ORDER BY
       CASE effective_sla_state WHEN 'overdue' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
       sla_deadline_at ASC NULLS LAST,
       created_at DESC,
       q_code ASC`;

function mapInboxRow(row) {
  const quotation = mapQuotation({
    quotation_code: row.q_code,
    code: row.q_code,
    sales_owner_username: row.sales_owner_username,
    customer_id: row.customer_id,
    contact_id: row.contact_id,
    customer_snapshot_id: row.customer_snapshot_id,
    contact_snapshot_id: row.contact_snapshot_id,
    cloned_from_snapshot_id: row.cloned_from_snapshot_id,
    workflow_status: row.workflow_status,
    business_outcome: row.business_outcome,
    current_cycle_id: row.current_cycle_id,
    created_at: row.created_at,
    created_by: row.created_by,
    cancelled_at: row.cancelled_at,
    cancelled_by: row.cancelled_by,
    customer_code: row.customer_code,
    customer_name: row.customer_name,
    cycle_number: row.cycle_number,
    cycle_type: row.cycle_type,
  });

  if (row.task_id == null) return { quotation, task: null };

  const task = mapTask({
    id: row.task_id,
    quotation_code: row.quotation_code,
    quotation_id: row.quotation_code,
    cycle_id: row.cycle_id,
    task_type: row.task_type,
    task_status: row.task_status,
    started_at: row.started_at,
    completed_at: row.completed_at,
    sla_started_at: row.sla_started_at,
    sla_deadline_at: row.sla_deadline_at,
    sla_completed_at: row.sla_completed_at,
    sla_duration_hours: row.sla_duration_hours,
    // Cùng giá trị dùng để lọc và sắp xếp (báo giá đã kết thúc → `normal`).
    sla_alert_state: row.effective_sla_state || "normal",
  });

  return { quotation, task };
}

/** Role có việc: task đang mở của vòng hiện tại. */
function taskModeCte(event, scope, params) {
  const username = getPrincipal(event).username;
  const conds = (scope.branches || [scope]).map((branch) => {
    params.push(branch.taskTypes);
    const taskTypesIdx = params.length;
    params.push(branch.workflowStatuses);
    const workflowIdx = params.length;
    let ownerSql = "";
    if (branch.ownerOnly) {
      params.push(username);
      ownerSql = ` AND lower(q.sales_owner_username) = lower($${params.length})`;
    }
    return `(t.task_type = ANY($${taskTypesIdx}::task_type_enum[]) AND q.workflow_status = ANY($${workflowIdx}::workflow_status_enum[])${ownerSql})`;
  });
  const scopeSql = conds.length === 1 ? conds[0] : `(${conds.join(" OR ")})`;

  return `
    WITH scoped AS (
      SELECT ${TASK_COLUMNS},
        ${QUOTATION_COLUMNS},
        ${slaStateSql("t")} AS effective_sla_state
      FROM quotation_tasks t
      INNER JOIN quotations q ON q.quotation_code = t.quotation_code
      ${QUOTATION_HEADER_JOINS}
      LEFT JOIN workflow_cycles wc ON wc.id = q.current_cycle_id
      WHERE t.cycle_id = q.current_cycle_id
        AND t.task_status IN ('pending'::task_status_enum, 'in_progress'::task_status_enum)
        AND ${scopeSql}
        AND ${STAGE_MATCH_SQL}
    )`;
}

/** Role chỉ đọc: mỗi báo giá (trừ nháp) một dòng, kèm task mới nhất của vòng hiện tại. */
function quotationModeCte(params) {
  params.push(ENDED_WORKFLOW);
  const endedIdx = params.length;

  return `
    WITH scoped AS (
      SELECT lt.*,
        ${QUOTATION_COLUMNS},
        CASE
          WHEN lt.task_id IS NULL THEN 'normal'::text
          WHEN q.workflow_status = ANY($${endedIdx}::workflow_status_enum[]) THEN 'normal'::text
          ELSE lt.task_sla_state
        END AS effective_sla_state
      FROM quotations q
      ${QUOTATION_HEADER_JOINS}
      LEFT JOIN workflow_cycles wc ON wc.id = q.current_cycle_id
      LEFT JOIN LATERAL (
        SELECT ${TASK_COLUMNS},
          ${slaStateSql("t")} AS task_sla_state
        FROM quotation_tasks t
        WHERE t.cycle_id = q.current_cycle_id
        ORDER BY ${TASK_STAGE_RANK_SQL} DESC, t.started_at DESC NULLS LAST
        LIMIT 1
      ) lt ON true
      WHERE q.workflow_status <> 'draft'::workflow_status_enum
    )`;
}

async function listTaskInbox(event, { slaAlertState }, pagination) {
  const scope = inboxScope(event);
  if (scope.mode === "none") {
    return { tasks: [], page: pagination.page, pageSize: pagination.pageSize, total: 0 };
  }

  const params = [];
  const scopedCte = scope.mode === "tasks" ? taskModeCte(event, scope, params) : quotationModeCte(params);

  let slaFilterSql = "";
  if (slaAlertState) {
    params.push(slaAlertState);
    slaFilterSql = ` AND effective_sla_state = $${params.length}`;
  }

  const baseCte = `${scopedCte},
    filtered AS (
      SELECT * FROM scoped WHERE 1=1${slaFilterSql}
    )
  `;

  const countResult = await query(`${baseCte} SELECT count(*)::int AS total FROM filtered`, params);
  const total = countResult.rows[0].total;

  params.push(pagination.pageSize);
  const limitIdx = params.length;
  params.push(pagination.offset);
  const offsetIdx = params.length;

  const rows = await query(
    `${baseCte}
     SELECT * FROM filtered
     ${ORDER_SQL}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );

  return {
    tasks: rows.rows.map(mapInboxRow),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total,
  };
}

module.exports = {
  listTaskInbox,
  slaStateSql,
  inboxScope,
  inboxTaskTypes,
  mapInboxRow,
  TASK_SCOPES,
  QUOTATION_READER_ROLES,
};
