/**
 * SLA của task (giờ, 24/7). Số giờ không còn ghi cứng ở đây: Admin cấu hình theo phiên bản trong bảng
 * `sla_configurations` (`057`; API cấu hình ở module `backend/configuration`). Khi tạo task, SQL gọi `public.sla_task_hours(task_type,
 * cycle_type, now())` để lấy phiên bản đang hiệu lực, ngay trong transaction đổi trạng thái: thiếu cấu hình thì DB
 * báo `SLA_CONFIGURATION_MISSING` và cả transition rollback (SLA §9.1).
 * QA và R&D dùng chung task `qa_rnd_review` (`051`); không có task Giám đốc (`055`).
 * Ngoại lệ: task Sales chốt kết quả `sales_closing` (QUO-13, `059`) có SLA cố định theo kết quả EXECUTOR,
 * không nằm trong cấu hình Admin (`SALES_CLOSING_HOURS`).
 */
/** Loại task Admin cấu hình SLA (`sla_configurations`). `sales_closing` (SLA cố định) và `sales_draft` (`061`, không SLA) không thuộc danh sách này. */
const TASK_TYPES = [
  "qa_rnd_review",
  "executor_consolidation",
];

/**
 * Task Sales chốt kết quả (`sales_closing`, QUO-13, `059`): mở khi EXECUTOR Hoàn thành; SLA theo kết quả của
 * EXECUTOR (user 2026-12-08): approved 24 giờ, rejected 2 giờ. Như nhau cho chu kỳ mới và gửi lại.
 */
const SALES_CLOSING_HOURS = {
  approved: 24,
  rejected: 2,
};

function salesClosingHours(workflowStatus) {
  return SALES_CLOSING_HOURS[workflowStatus] ?? 2;
}

/** Created `in_progress` when Sales submits; task and SLA clock start at submit time. */
const SUBMIT_TASK_TYPES = ["qa_rnd_review"];

/** Ngưỡng «Gần đến hạn» cố định 50% thời lượng (CFG-004, ADM-008). */
const WARNING_THRESHOLD_PERCENT = 50;

function computeSlaAlertState(startedAt, deadlineAt, completedAt, now = new Date()) {
  if (completedAt) return "normal";
  if (!deadlineAt) return "normal";
  const deadline = new Date(deadlineAt).getTime();
  const start = startedAt ? new Date(startedAt).getTime() : deadline;
  const nowMs = now.getTime();
  if (nowMs > deadline) return "overdue";
  const total = deadline - start;
  if (total <= 0) return "normal";
  const elapsed = nowMs - start;
  if (elapsed >= total * (WARNING_THRESHOLD_PERCENT / 100)) return "warning";
  return "normal";
}

/**
 * Nguồn SLA cho INSERT task: `public.sla_task_hours(...) sla` (một dòng: `configuration_id`, `duration_hours`).
 * `taskTypeSql` / `cycleTypeSql` là biểu thức SQL (tham số `$n` hoặc literal đã kiểm). Dùng sau `FROM` hoặc
 * `CROSS JOIN LATERAL`.
 */
function slaSourceSql(taskTypeSql, cycleTypeSql, alias = "sla") {
  return `public.sla_task_hours(${taskTypeSql}::task_type_enum, ${cycleTypeSql}::cycle_type_enum, now()) ${alias}`;
}

/** Giá trị cho các cột `sla_duration_hours, sla_configuration_id, sla_started_at, sla_deadline_at` (theo thứ tự). */
function slaColumnsSql(alias = "sla") {
  return `${alias}.duration_hours, ${alias}.configuration_id, now(), now() + (${alias}.duration_hours * interval '1 hour')`;
}

module.exports = {
  salesClosingHours,
  SALES_CLOSING_HOURS,
  TASK_TYPES,
  SUBMIT_TASK_TYPES,
  WARNING_THRESHOLD_PERCENT,
  computeSlaAlertState,
  slaSourceSql,
  slaColumnsSql,
};
