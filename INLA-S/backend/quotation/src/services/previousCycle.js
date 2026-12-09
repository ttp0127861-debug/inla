const { query } = require("inla-s-db");

/**
 * Gửi lại báo giá (user decision 2026-12-09): đọc «kết quả vòng trước» cho chu kỳ `re_submit` đang mở.
 * Kết quả từng SKU được chụp vào `quotation_cycle_line_results` (`063`) lúc `resubmit/prepare`, vì
 * `quotation_line_execution` bị xóa giá / cờ từ chối để EXECUTOR tổng hợp lại.
 */

function timeMs(value) {
  if (value == null) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * SKU mang từ vòng trước: dòng tạo trước chu kỳ `re_submit` hiện tại. SKU thêm (hoặc xóa rồi thêm lại trùng số)
 * trong nháp gửi lại có `created_at` mới hơn chu kỳ. Chu kỳ `new` → luôn `false`.
 */
function isCarriedFromPreviousCycle(lineCreatedAt, cycle) {
  if (!cycle || cycle.cycle_type !== "re_submit") return false;
  const line = timeMs(lineCreatedAt);
  const start = timeMs(cycle.created_at);
  if (line == null || start == null) return false;
  return line < start;
}

async function loadCycleRow(cycleId) {
  if (!cycleId) return null;
  const result = await query(`SELECT * FROM workflow_cycles WHERE id = $1`, [cycleId]);
  return result.rows[0] || null;
}

/**
 * `previousCycleResult` của response chi tiết / landing. Null khi chu kỳ hiện tại không phải `re_submit`
 * hoặc không còn chu kỳ trước. `lines` rỗng khi chu kỳ trước kết thúc trước `063` (không có bản chụp).
 */
async function loadPreviousCycleResult(quotationCode, cycle) {
  if (!cycle || cycle.cycle_type !== "re_submit") return null;
  const prev = await query(
    `SELECT * FROM workflow_cycles
     WHERE quotation_code = $1 AND cycle_number < $2
     ORDER BY cycle_number DESC LIMIT 1`,
    [quotationCode, cycle.cycle_number]
  );
  const prevCycle = prev.rows[0];
  if (!prevCycle) return null;
  const [lines, opened] = await Promise.all([
    query(
      `SELECT line_number, item_name, unit_price, executor_rejected, executor_rejection_reason
       FROM quotation_cycle_line_results WHERE cycle_id = $1 ORDER BY line_number`,
      [prevCycle.id]
    ),
    query(
      `SELECT from_status FROM quotation_workflow_events
       WHERE cycle_id = $1 AND action_type = 'resubmit_open'::workflow_action_type_enum
       ORDER BY action_at DESC LIMIT 1`,
      [cycle.id]
    ),
  ]);
  return {
    cycleNumber: prevCycle.cycle_number,
    cycleType: prevCycle.cycle_type,
    workflowStatus: opened.rows[0]?.from_status ?? null,
    endedAt: prevCycle.ended_at ?? null,
    lines: lines.rows.map((r) => ({
      lineNumber: r.line_number,
      itemName: r.item_name ?? null,
      unitPrice: r.unit_price == null ? null : Number(r.unit_price),
      executorRejected: r.executor_rejected === true,
      executorRejectionReason: r.executor_rejection_reason ?? null,
    })),
  };
}

module.exports = { isCarriedFromPreviousCycle, loadCycleRow, loadPreviousCycleResult };
