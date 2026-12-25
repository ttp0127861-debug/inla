const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { WORKFLOW_BY_TASK_COMPLETE, taskTypesForStatus } = require("./workflow");
const { computeSlaAlertState, slaSourceSql, slaColumnsSql, salesClosingHours } = require("./sla");
const { buildQuotationDetail } = require("./aggregate");
const { fetchQuotationRow } = require("./access");
const { fetchExecutorLinesForQuotation, evaluateExecutorComplete } = require("./lineItemExecutor");
const { mapExecutorConsolidation, mapQuotation } = require("./mappers");
const {
  validateQaCompleteForQuotation,
  validateRndCompleteForQuotation,
  fetchLineNumbersOrdered,
  fetchQaLinesForQuotation,
  fetchRndLinesForQuotation,
} = require("./qaRndLinePayload");
const { assertTaskStage, assertTaskNotCompleted } = require("../lib/workflowLocks");
const { quotationCode } = require("../lib/quotationKey");

const STATUS_FOR_TASK = {
  qa_rnd_review: "qa_rnd_review",
  executor_consolidation: "executor_consolidation",
};

async function loadTask(cycleId, taskType) {
  const result = await query(
    `SELECT * FROM quotation_tasks WHERE cycle_id = $1 AND task_type = $2::task_type_enum`,
    [cycleId, taskType]
  );
  return result.rows[0] || null;
}

/** Dòng chưa có file `rnd` đang sống (QUO-07: mỗi SKU ít nhất 1 file R&D trước khi hoàn thành). */
async function linesWithoutRndAttachment(code) {
  const result = await query(
    `SELECT li.line_number
     FROM quotation_line_items li
     WHERE li.quotation_code = $1
       AND NOT EXISTS (
         SELECT 1 FROM quotation_attachments a
         WHERE a.quotation_code = li.quotation_code AND a.line_number = li.line_number
           AND a.section = 'rnd'::attachment_section_enum AND a.deleted_at IS NULL
       )
     ORDER BY li.line_number`,
    [code]
  );
  return result.rows.map((r) => r.line_number);
}

/**
 * Ghi version file `rnd` đang sống cho chu kỳ hiện tại (`quotation_cycle_attachments`, `053`), trong transaction
 * hoàn thành task chung: version mới nhất của mỗi file trong `quotation_attachments_snapshot` (`045`).
 */
function captureCycleRndAttachments(txn, code, cycleId, username, checkedHash) {
  return txn.query(
    `INSERT INTO quotation_cycle_attachments (
       cycle_id, quotation_code, line_number, section, attachment, version, captured_by
     )
     SELECT $2, a.quotation_code, a.line_number, a.section, a.attachment, s.version, $3
     FROM quotation_attachments a
     JOIN LATERAL (
       SELECT max(version) AS version FROM quotation_attachments_snapshot s
       WHERE s.quotation_code = a.quotation_code AND s.line_number = a.line_number
         AND s.section = a.section AND s.attachment = a.attachment
     ) s ON s.version IS NOT NULL
     WHERE a.quotation_code = $1 AND a.section = 'rnd'::attachment_section_enum AND a.deleted_at IS NULL
       AND ${checkedDataHashSql("qa_rnd_review", 1)} = $4
     ON CONFLICT DO NOTHING`,
    [code, cycleId, username, checkedHash]
  );
}

/** QUO-13: task Sales chốt kết quả chỉ đóng qua `POST /quotations/{code}/close`. */
function salesClosingViaClose() {
  return fail(409, "CONFLICT", "Use POST /quotations/{code}/close to close the quotation.");
}

/** `sales_draft` (`061`) mở khi tạo nháp và đóng khi submit; không start/complete tay. */
function salesDraftViaSubmit() {
  return fail(409, "CONFLICT", "Use POST /quotations/{code}/submit to finish the draft.");
}

async function startTask(event, row, taskType) {
  if (taskType === "sales_closing") return salesClosingViaClose();
  if (taskType === "sales_draft") return salesDraftViaSubmit();
  const stageErr = assertTaskStage(row.workflow_status, taskType);
  if (stageErr) return stageErr;
  const task = await loadTask(row.current_cycle_id, taskType);
  if (!task) return fail(404, "NOT_FOUND", "Task not found.");
  const completedErr = assertTaskNotCompleted(task.task_status);
  if (completedErr) return completedErr;
  const { username, role } = getPrincipal(event);
  const hours = task.sla_duration_hours;

  // Sự kiện chỉ ghi khi UPDATE thật sự đổi task (pending → in_progress hoặc đặt started_at lần đầu).
  await runWithRequestContext(event, (txn) => [
    txn.query(
      `WITH started AS (
         UPDATE quotation_tasks
         SET task_status = CASE WHEN task_status = 'pending' THEN 'in_progress'::task_status_enum ELSE task_status END,
             started_at = COALESCE(started_at, now()),
             sla_started_at = COALESCE(sla_started_at, now()),
             sla_deadline_at = COALESCE(sla_deadline_at, now() + ($3::numeric * interval '1 hour'))
         WHERE id = $1 AND cycle_id = $2
           AND (task_status = 'pending' OR started_at IS NULL)
         RETURNING id
       )
       INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       )
       SELECT $4, $2, $5::workflow_status_enum, $5::workflow_status_enum,
         'task_start'::workflow_action_type_enum, $6, $7
       FROM started`,
      [task.id, row.current_cycle_id, String(hours), quotationCode(row), row.workflow_status, username, role]
    ),
  ]);

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

/**
 * Kiểm trước khi Hoàn thành. `qa_rnd_review`: QA + R&D mọi dòng và ≥ 1 file R&D mỗi SKU.
 * `executor_consolidation` (QUO-08, `054`): VAT 0–100, mỗi SKU có đơn giá > 0 hoặc bị từ chối kèm lý do; không kiểm file.
 * Lỗi → `{ error }` (400); hợp lệ → `{ executor }` (kết quả executor) hoặc `{}`.
 */
async function validateComplete(row, taskType) {
  // Shared task: only R&D completes it. QA data (every line, QA rules), R&D data (every line, R&D rules)
  // and at least one living R&D file per line.
  if (taskType === "qa_rnd_review") {
    const qaErr = await validateQaCompleteForQuotation(quotationCode(row));
    if (qaErr) return { error: qaErr };
    const rndErr = await validateRndCompleteForQuotation(quotationCode(row));
    if (rndErr) return { error: rndErr };
    const missing = await linesWithoutRndAttachment(quotationCode(row));
    if (missing.length) {
      return {
        error: fail(
          400,
          "VALIDATION_ERROR",
          missing.map((n) => `Dòng ${n} — Cần ít nhất 1 tệp đính kèm R&D`).join("\n")
        ),
      };
    }
  }

  if (taskType === "executor_consolidation") {
    const [header, lines] = await Promise.all([
      query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [row.current_cycle_id]),
      fetchExecutorLinesForQuotation(quotationCode(row)),
    ]);
    const result = evaluateExecutorComplete(mapExecutorConsolidation(header.rows[0]), lines);
    if (result.error) return { error: result.error };
    return { executor: result };
  }

  return {};
}

/** Bảng dữ liệu mà `validateComplete` kiểm, theo task. */
const CHECKED_ROWS = {
  qa_rnd_review: [
    ["quotation_line_items_qa", "d.line_number"],
    ["quotation_line_items_rnd", "d.line_number"],
    ["quotation_line_items_rnd_print_plates", "d.line_number, d.plate_no"],
  ],
  executor_consolidation: [
    ["quotation_line_execution", "d.line_number"],
    ["quotation_executor_consolidation", "d.workflow_cycle_id"],
  ],
};

/** Dấu vân tay dữ liệu được kiểm của một báo giá (`codeParam` = số tham số chứa quotation_code). */
function checkedDataHashSql(taskType, codeParam) {
  const parts = CHECKED_ROWS[taskType].map(
    ([table, order]) =>
      `(SELECT jsonb_agg(to_jsonb(d) ORDER BY ${order})::text FROM ${table} d WHERE d.quotation_code = $${codeParam})`
  );
  return `md5(concat(${parts.join(", ")}))`;
}

async function fetchCheckedDataHash(code, taskType) {
  const result = await query(`SELECT ${checkedDataHashSql(taskType, 1)} AS checked_hash`, [code]);
  return result.rows[0]?.checked_hash ?? null;
}

/** Created `in_progress` on entry (task and SLA start together), like the shared QA + R&D task (`054`). */
const IN_PROGRESS_ON_ENTRY = new Set(["executor_consolidation"]);

/** Task row for the stage that `moved` just entered; the SLA clock starts on entry. */
/**
 * CTE tạo task kế tiếp khi `moved` có dòng. SLA lấy từ phiên bản cấu hình đang hiệu lực (`057`) theo loại chu kỳ
 * `$${cycleTypeParam}`; thiếu cấu hình → DB lỗi `SLA_CONFIGURATION_MISSING`, cả transition rollback.
 */
function nextTaskCte(taskType, cycleParam, cycleTypeParam) {
  const status = IN_PROGRESS_ON_ENTRY.has(taskType) ? "in_progress" : "pending";
  const startedAt = status === "in_progress" ? "now()" : "NULL";
  return `next_task AS (
             INSERT INTO quotation_tasks (
               quotation_code, cycle_id, task_type, task_status, started_at,
               sla_duration_hours, sla_configuration_id, sla_started_at, sla_deadline_at
             )
             SELECT moved.quotation_code, $${cycleParam}, '${taskType}'::task_type_enum, '${status}'::task_status_enum,
               ${startedAt}, ${slaColumnsSql()}
             FROM moved
             CROSS JOIN LATERAL ${slaSourceSql(`'${taskType}'`, `$${cycleTypeParam}`)}
             ON CONFLICT (cycle_id, task_type) DO NOTHING
           )`;
}

/**
 * Task Sales chốt kết quả (QUO-13, `059`): SLA cố định theo kết quả EXECUTOR (tham số giờ), không lấy từ
 * cấu hình Admin, nên `sla_configuration_id` NULL.
 */
function salesClosingTaskCte(cycleParam, hoursParam) {
  return `next_task AS (
             INSERT INTO quotation_tasks (
               quotation_code, cycle_id, task_type, task_status, started_at,
               sla_duration_hours, sla_started_at, sla_deadline_at
             )
             SELECT moved.quotation_code, $${cycleParam}, 'sales_closing'::task_type_enum, 'in_progress'::task_status_enum,
               now(), $${hoursParam}::numeric, now(), now() + ($${hoursParam}::numeric * interval '1 hour')
             FROM moved
             ON CONFLICT (cycle_id, task_type) DO NOTHING
           )`;
}

async function completeTask(event, row, taskType) {
  if (taskType === "sales_closing") return salesClosingViaClose();
  if (taskType === "sales_draft") return salesDraftViaSubmit();
  const stageErr = assertTaskStage(row.workflow_status, taskType);
  if (stageErr) return stageErr;
  const task = await loadTask(row.current_cycle_id, taskType);
  if (!task) return fail(404, "NOT_FOUND", "Task not found.");
  const completedErr = assertTaskNotCompleted(task.task_status);
  if (completedErr) return completedErr;

  // Đọc dấu vân tay TRƯỚC khi kiểm: có lần lưu chen vào sau đó thì các câu ghi bên dưới không khớp.
  const checkedHash = await fetchCheckedDataHash(quotationCode(row), taskType);
  const validation = await validateComplete(row, taskType);
  if (validation.error) return validation.error;

  const { username, role } = getPrincipal(event);
  const alert = computeSlaAlertState(task.sla_started_at, task.sla_deadline_at, null, new Date());
  const fromStatus = row.workflow_status;
  const nextStatus = WORKFLOW_BY_TASK_COMPLETE[taskType];

  const results = await runWithRequestContext(event, (txn) => {
    const stmts = [
      txn.query(
        `SELECT workflow_status FROM quotations WHERE quotation_code = $1 FOR UPDATE`,
        [quotationCode(row)]
      ),
      // Sự kiện gắn vào kết quả UPDATE: gọi lặp (task đã completed) trả 0 dòng và không ghi thêm sự kiện.
      txn.query(
        `WITH done AS (
           UPDATE quotation_tasks
           SET task_status = 'completed'::task_status_enum,
               completed_at = now(),
               sla_completed_at = now(),
               sla_alert_state = $3::sla_alert_state_enum
           WHERE id = $1 AND cycle_id = $2 AND task_status != 'completed'::task_status_enum
             AND ${checkedDataHashSql(taskType, 4)} = $8
           RETURNING id
         ),
         ev AS (
           INSERT INTO quotation_workflow_events (
             quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
           )
           SELECT $4, $2, $5::workflow_status_enum, $5::workflow_status_enum,
             'task_complete'::workflow_action_type_enum, $6, $7
           FROM done
           RETURNING 1
         )
         SELECT id FROM done`,
        [task.id, row.current_cycle_id, alert, quotationCode(row), fromStatus, username, role, checkedHash]
      ),
    ];

    if (taskType === "qa_rnd_review") {
      stmts.push(captureCycleRndAttachments(txn, quotationCode(row), row.current_cycle_id, username, checkedHash));
      stmts.push(
        txn.query(
          `WITH moved AS (
             UPDATE quotations q SET
               workflow_status = 'executor_consolidation'::workflow_status_enum
             WHERE q.quotation_code = $1
               AND q.workflow_status = 'qa_rnd_review'::workflow_status_enum
               AND ${checkedDataHashSql("qa_rnd_review", 1)} = $6
             RETURNING q.quotation_code AS quotation_code
           ),
           ${nextTaskCte("executor_consolidation", 3, 5)}
           INSERT INTO quotation_workflow_events (
             quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
           )
           SELECT $1, $3, 'qa_rnd_review'::workflow_status_enum, 'executor_consolidation'::workflow_status_enum,
             'task_complete'::workflow_action_type_enum, $2, $4
           FROM moved`,
          [quotationCode(row), username, row.current_cycle_id, role, row.cycle_type, checkedHash]
        )
      );
    } else if (taskType === "executor_consolidation") {
      // QUO-08 (`054`): EXECUTOR Hoàn thành kết thúc bước tổng hợp. ≥ 1 SKU có giá → approved (outcome not_updated);
      // mọi SKU bị từ chối → rejected. Không còn bước Giám đốc (`055`). Báo giá về Sales chủ: task `sales_closing`
      // in_progress, SLA approved 24 giờ / rejected 2 giờ (QUO-13, `059`).
      const { outcome, firstRejectionReason } = validation.executor;
      stmts.push(
        txn.query(
          `WITH moved AS (
             UPDATE quotations q SET
               workflow_status = $3::workflow_status_enum,
               business_outcome = CASE WHEN $3::text = 'approved' THEN 'not_updated'::business_outcome_enum
                 ELSE q.business_outcome END
             WHERE q.quotation_code = $1
               AND q.workflow_status = 'executor_consolidation'::workflow_status_enum
               AND ${checkedDataHashSql("executor_consolidation", 1)} = $9
             RETURNING q.quotation_code AS quotation_code
           ),
           ${salesClosingTaskCte(4, 8)}
           INSERT INTO quotation_workflow_events (
             quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
           )
           SELECT $1, $4, 'executor_consolidation'::workflow_status_enum, $3::workflow_status_enum,
             $5::workflow_action_type_enum, $2, $6, $7
           FROM moved`,
          [
            quotationCode(row),
            username,
            outcome,
            row.current_cycle_id,
            outcome === "approved" ? "approve" : "reject",
            role,
            firstRejectionReason,
            salesClosingHours(outcome),
            checkedHash,
          ]
        )
      );
    } else if (nextStatus) {
      const [nextTaskType] = taskTypesForStatus(nextStatus);
      stmts.push(
        txn.query(
          `WITH moved AS (
             UPDATE quotations q SET workflow_status = $4::workflow_status_enum
             WHERE q.quotation_code = $1 AND q.workflow_status = $3::workflow_status_enum
             RETURNING q.quotation_code AS quotation_code
           ),
           ${nextTaskCte(nextTaskType, 5, 7)}
           INSERT INTO quotation_workflow_events (
             quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
           )
           SELECT $1, $5, $3::workflow_status_enum, $4::workflow_status_enum,
             'task_complete'::workflow_action_type_enum, $2, $6
           FROM moved`,
          [
            quotationCode(row),
            username,
            fromStatus,
            nextStatus,
            row.current_cycle_id,
            role,
            row.cycle_type,
          ]
        )
      );
    }
    return stmts;
  });

  const taskUpdate = results[1];
  if (!taskUpdate?.rows?.[0]) {
    const latest = await loadTask(row.current_cycle_id, taskType);
    return (
      assertTaskNotCompleted(latest?.task_status) ||
      fail(409, "CONFLICT", "Data changed while completing the task. Reload and try again.")
    );
  }

  if (taskType === "qa_rnd_review") return loadQaRndCompleteResponse(quotationCode(row));
  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

/**
 * Response của R&D Hoàn thành task chung (user 2026-12-08): header báo giá (trạng thái mới) và dữ liệu QA + R&D
 * đã chốt của từng SKU, cùng khuôn `GET …/line-items/{n}/qa` và `PUT …/rnd`. Không kèm dữ liệu Sales hay EXECUTOR.
 */
async function loadQaRndCompleteResponse(code) {
  const [quotationRow, lineNumbers, qaLines, rndLines] = await Promise.all([
    fetchQuotationRow(code),
    fetchLineNumbersOrdered(code),
    fetchQaLinesForQuotation(code),
    fetchRndLinesForQuotation(code),
  ]);
  const qaByLine = new Map(qaLines.map((l) => [l.lineNumber, l]));
  const rndByLine = new Map(rndLines.map((l) => [l.lineNumber, l]));
  return {
    quotation: mapQuotation(quotationRow),
    lineItems: lineNumbers.map((lineNumber) => ({
      lineNumber,
      qaData: qaByLine.get(lineNumber) ?? null,
      rndData: rndByLine.get(lineNumber) ?? null,
    })),
  };
}

module.exports = { startTask, completeTask, loadTask, loadQaRndCompleteResponse, STATUS_FOR_TASK };
