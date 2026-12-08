const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { computeSlaAlertState } = require("./sla");
const { fetchQuotationRow } = require("./access");
const { loadQuotationLanding } = require("./quotationLanding");
const { quotationCode } = require("../lib/quotationKey");

/**
 * QUO-13 — Sales chốt kết quả (`POST /quotations/{code}/close`, migration `059`, user decision 2026-12-08).
 * Sau khi EXECUTOR Hoàn thành, báo giá `approved` / `rejected` về Sales chủ kèm task `sales_closing`.
 * - approved: mỗi SKU có giá (EXECUTOR không từ chối) chốt won (giá bán thực tế > 0 và ≥ đơn giá EXECUTOR
 *   của SKU đó) hoặc lost (lý do ≤ 4000);
 *   ≥ 1 SKU won → `business_outcome = won`, còn lại `lost`.
 * - rejected: không nhập gì; `business_outcome` giữ `not_updated`.
 * Cả hai → `workflow_status = closed`, task `sales_closing` completed, sự kiện `task_complete` + `close`.
 */

const LOST_REASON_MAX = 4000;
const NUMERIC_LIMIT = 1e16;
const CLOSABLE = new Set(["approved", "rejected"]);

/** SKU của báo giá kèm cờ EXECUTOR từ chối và đơn giá EXECUTOR. */
async function loadClosingLines(code) {
  const result = await query(
    `SELECT li.line_number, COALESCE(ex.executor_rejected, false) AS executor_rejected, ex.unit_price
     FROM quotation_line_items li
     LEFT JOIN quotation_line_execution ex
       ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
     WHERE li.quotation_code = $1
     ORDER BY li.line_number`,
    [code]
  );
  return result.rows.map((r) => ({
    lineNumber: r.line_number,
    executorRejected: r.executor_rejected === true,
    unitPrice: r.unit_price == null ? null : Number(r.unit_price),
  }));
}

async function loadSalesClosingTask(cycleId) {
  const result = await query(
    `SELECT * FROM quotation_tasks WHERE cycle_id = $1 AND task_type = 'sales_closing'::task_type_enum`,
    [cycleId]
  );
  return result.rows[0] || null;
}

const invalid = (path) => fail(400, "VALIDATION_ERROR", `Invalid ${path}.`);

/**
 * Kiểm body khi chốt báo giá approved. `lines` = mọi SKU của báo giá (`loadClosingLines`).
 * Lỗi kiểu / tập dòng → 400 một câu; lỗi luật → 400 liệt kê mọi lỗi (mỗi dòng một câu, theo thứ tự dòng).
 * Trả `{ error }` hoặc `{ results: [{ lineNumber, won, actualUnitPrice, lostReason }], outcome }`.
 */
function evaluateApprovedClose(body, lines) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: fail(400, "VALIDATION_ERROR", "Invalid body.") };
  if (!Array.isArray(body.lineItems)) return { error: fail(400, "VALIDATION_ERROR", "lineItems must be an array.") };

  const parsed = [];
  for (let i = 0; i < body.lineItems.length; i += 1) {
    const item = body.lineItems[i];
    const at = `lineItems[${i}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) return { error: invalid(at) };
    if (!Number.isInteger(item.lineNumber) || item.lineNumber < 1) return { error: invalid(`${at}.lineNumber`) };
    if (typeof item.won !== "boolean") return { error: invalid(`${at}.won`) };
    const price = item.actualUnitPrice;
    if (price !== undefined && price !== null) {
      if (typeof price !== "number" || !Number.isFinite(price) || Math.abs(price) >= NUMERIC_LIMIT) {
        return { error: invalid(`${at}.actualUnitPrice`) };
      }
    }
    const reason = item.lostReason;
    if (reason !== undefined && reason !== null && typeof reason !== "string") return { error: invalid(`${at}.lostReason`) };
    parsed.push({
      lineNumber: item.lineNumber,
      won: item.won,
      actualUnitPrice: price ?? null,
      lostReason: typeof reason === "string" && reason.trim() ? reason.trim() : null,
    });
  }

  const byNumber = new Map(lines.map((l) => [l.lineNumber, l]));
  const seen = new Set();
  for (const p of parsed) {
    const line = byNumber.get(p.lineNumber);
    if (!line) return { error: fail(400, "VALIDATION_ERROR", `lineItems references unknown lineNumber ${p.lineNumber}.`) };
    if (line.executorRejected) {
      return {
        error: fail(400, "VALIDATION_ERROR", `lineNumber ${p.lineNumber} was rejected by EXECUTOR and has no result.`),
      };
    }
    if (seen.has(p.lineNumber)) return { error: fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${p.lineNumber} in lineItems.`) };
    seen.add(p.lineNumber);
  }
  for (const line of lines) {
    if (!line.executorRejected && !seen.has(line.lineNumber)) {
      return { error: fail(400, "VALIDATION_ERROR", `lineItems is missing lineNumber ${line.lineNumber}.`) };
    }
  }

  const sorted = parsed.slice().sort((a, b) => a.lineNumber - b.lineNumber);
  const messages = [];
  for (const p of sorted) {
    const err = closingLineRuleError(p, byNumber.get(p.lineNumber).unitPrice);
    if (err) messages.push(`Dòng ${p.lineNumber} — ${err}`);
  }
  if (messages.length) return { error: fail(400, "VALIDATION_ERROR", messages.join("\n")) };

  return {
    results: sorted,
    outcome: sorted.some((p) => p.won) ? "won" : "lost",
  };
}

const formatVnd = (v) => `${v.toLocaleString("vi-VN")} VNĐ`;

/**
 * Luật một SKU: won → giá bán thực tế > 0 và ≥ `executorUnitPrice` (nếu có), không lý do;
 * lost → lý do (≤ 4000), không giá.
 */
function closingLineRuleError(p, executorUnitPrice = null) {
  if (p.won) {
    if (p.actualUnitPrice == null) return "Nhập giá bán thực tế";
    if (!(p.actualUnitPrice > 0)) return "Giá bán thực tế phải lớn hơn 0";
    if (executorUnitPrice != null && p.actualUnitPrice < executorUnitPrice) {
      return `Giá bán thực tế phải ≥ đơn giá được duyệt. (${formatVnd(executorUnitPrice)})`;
    }
    if (p.lostReason) return "SKU won không được có lý do lost";
    return null;
  }
  if (!p.lostReason) return "Nhập lý do lost";
  if (p.lostReason.length > LOST_REASON_MAX) return `Lý do lost tối đa ${LOST_REASON_MAX} ký tự`;
  if (p.actualUnitPrice != null) return "SKU lost không được có giá bán thực tế";
  return null;
}

/** Báo giá rejected: không có dữ liệu chốt; `lineItems` (nếu gửi) phải rỗng. */
function evaluateRejectedClose(body) {
  if (body === undefined || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) return { error: fail(400, "VALIDATION_ERROR", "Invalid body.") };
  if (body.lineItems !== undefined && body.lineItems !== null) {
    if (!Array.isArray(body.lineItems) || body.lineItems.length > 0) {
      return { error: fail(400, "VALIDATION_ERROR", "lineItems must be empty when closing a rejected quotation.") };
    }
  }
  return {};
}

async function closeQuotation(event, row, body) {
  const fromStatus = row.workflow_status;
  if (!CLOSABLE.has(fromStatus)) {
    return fail(409, "CONFLICT", "Only approved or rejected quotations can be closed.");
  }
  const task = await loadSalesClosingTask(row.current_cycle_id);
  if (!task || task.task_status === "completed") {
    return fail(409, "CONFLICT", "Sales closing task is not open.");
  }

  const code = quotationCode(row);
  let results = [];
  let outcome = null;
  if (fromStatus === "approved") {
    const evaluated = evaluateApprovedClose(body, await loadClosingLines(code));
    if (evaluated.error) return evaluated.error;
    ({ results, outcome } = evaluated);
  } else {
    const evaluated = evaluateRejectedClose(body);
    if (evaluated.error) return evaluated.error;
  }

  const { username, role } = getPrincipal(event);
  const alert = computeSlaAlertState(task.sla_started_at, task.sla_deadline_at, null, new Date());
  const [closed] = await runWithRequestContext(event, (txn) => [
    // Mọi bước phụ thuộc `moved`: báo giá đã bị chốt / đổi trạng thái song song thì không ghi gì.
    txn.query(
      `WITH moved AS (
         UPDATE quotations q SET
           workflow_status = 'closed'::workflow_status_enum,
           business_outcome = COALESCE($3::business_outcome_enum, q.business_outcome)
         WHERE q.quotation_code = $1 AND q.workflow_status = $2::workflow_status_enum
         RETURNING q.quotation_code
       ),
       lines AS (
         UPDATE quotation_line_execution ex SET
           sales_won = v.won,
           sales_actual_unit_price = v.price,
           sales_lost_reason = v.reason,
           updated_at = now()
         FROM unnest($4::int[], $5::boolean[], $6::numeric[], $7::text[]) AS v(line_number, won, price, reason), moved
         WHERE ex.quotation_code = moved.quotation_code AND ex.line_number = v.line_number
         RETURNING 1
       ),
       task AS (
         UPDATE quotation_tasks SET
           task_status = 'completed'::task_status_enum,
           completed_at = now(),
           sla_completed_at = now(),
           sla_alert_state = $8::sla_alert_state_enum
         WHERE id = $9 AND task_status <> 'completed'::task_status_enum AND EXISTS (SELECT 1 FROM moved)
         RETURNING id
       ),
       task_event AS (
         INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         )
         SELECT quotation_code, $10, $2::workflow_status_enum, $2::workflow_status_enum,
           'task_complete'::workflow_action_type_enum, $11, $12
         FROM moved
       )
       INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       )
       SELECT quotation_code, $10, $2::workflow_status_enum, 'closed'::workflow_status_enum,
         'close'::workflow_action_type_enum, $11, $12
       FROM moved
       RETURNING quotation_code`,
      [
        code,
        fromStatus,
        outcome,
        results.map((r) => r.lineNumber),
        results.map((r) => r.won),
        results.map((r) => (r.won ? r.actualUnitPrice : null)),
        results.map((r) => (r.won ? null : r.lostReason)),
        alert,
        task.id,
        row.current_cycle_id,
        username,
        role,
      ]
    ),
  ]);

  if (!closed?.rows?.[0]) {
    return fail(409, "CONFLICT", "Quotation is no longer open for closing.");
  }
  return loadQuotationLanding(await fetchQuotationRow(code));
}

module.exports = {
  closeQuotation,
  evaluateApprovedClose,
  evaluateRejectedClose,
  closingLineRuleError,
  LOST_REASON_MAX,
};
