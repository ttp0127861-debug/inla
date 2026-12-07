const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { WORKFLOW_BY_TASK_COMPLETE, taskTypesForStatus } = require("./workflow");
const { computeSlaAlertState, slaHoursForTask } = require("./sla");
const { buildQuotationDetail } = require("./aggregate");
const { fetchQuotationRow } = require("./access");
const { validateConsolidationLinePrices } = require("./lineItems");
const { validateQaCompleteForQuotation, validateRndCompleteForQuotation } = require("./qaRndLinePayload");
const { assertTaskStage, assertTaskNotCompleted } = require("../lib/workflowLocks");
const { quotationCode } = require("../lib/quotationKey");

const STATUS_FOR_TASK = {
  qa_rnd_review: "qa_rnd_review",
  executor_consolidation: "executor_consolidation",
  director_review: "director_review",
};

/** Executor consolidation: file minimum only when `ATTACHMENTS_ENABLED=true`. R&D files are always checked. */
const ATT_SECTION_BY_TASK = {
  executor_consolidation: { section: "executor_consolidation", role: "EXECUTOR" },
};

function attachmentsEnforced() {
  return process.env.ATTACHMENTS_ENABLED === "true";
}

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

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
function captureCycleRndAttachments(txn, code, cycleId, username) {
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
     ON CONFLICT DO NOTHING`,
    [code, cycleId, username]
  );
}

async function countAttachments(code, section, role) {
  const result = await query(
    `SELECT count(*)::int AS n FROM quotation_attachments
     WHERE quotation_code = $1 AND section = $2::attachment_section_enum
       AND deleted_at IS NULL`,
    [code, section]
  );
  return result.rows[0].n;
}

async function startTask(event, row, taskType) {
  const stageErr = assertTaskStage(row.workflow_status, taskType);
  if (stageErr) return stageErr;
  const task = await loadTask(row.current_cycle_id, taskType);
  if (!task) return fail(404, "NOT_FOUND", "Task not found.");
  const completedErr = assertTaskNotCompleted(task.task_status);
  if (completedErr) return completedErr;
  const { username, role } = getPrincipal(event);
  const hours = task.sla_duration_hours;

  await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotation_tasks
       SET task_status = CASE WHEN task_status = 'pending' THEN 'in_progress'::task_status_enum ELSE task_status END,
           started_at = COALESCE(started_at, now()),
           sla_started_at = COALESCE(sla_started_at, now()),
           sla_deadline_at = COALESCE(sla_deadline_at, now() + ($3::numeric * interval '1 hour'))
       WHERE id = $1 AND cycle_id = $2`,
      [task.id, row.current_cycle_id, String(hours)]
    ),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       ) VALUES ($1, $2, $3::workflow_status_enum, $3::workflow_status_enum,
         'task_start'::workflow_action_type_enum, $4, $5)`,
      [quotationCode(row), row.current_cycle_id, row.workflow_status, username, role]
    ),
  ]);

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

async function validateComplete(row, taskType) {
  const attRule = ATT_SECTION_BY_TASK[taskType];
  if (attRule && attachmentsEnforced()) {
    const n = await countAttachments(quotationCode(row), attRule.section, attRule.role);
    if (n < 1) {
      return fail(400, "VALIDATION_ERROR", `At least one ${attRule.role} attachment is required.`);
    }
  }

  // Shared task: only R&D completes it. QA data (every line, QA rules), R&D data (every line, R&D rules)
  // and at least one living R&D file per line (always, not behind ATTACHMENTS_ENABLED).
  if (taskType === "qa_rnd_review") {
    const qaErr = await validateQaCompleteForQuotation(quotationCode(row));
    if (qaErr) return qaErr;
    const rndErr = await validateRndCompleteForQuotation(quotationCode(row));
    if (rndErr) return rndErr;
    const missing = await linesWithoutRndAttachment(quotationCode(row));
    if (missing.length) {
      return fail(
        400,
        "VALIDATION_ERROR",
        missing.map((n) => `Dòng ${n} — Cần ít nhất 1 tệp đính kèm R&D`).join("\n")
      );
    }
  }

  if (taskType === "executor_consolidation") {
    const lineErr = await validateConsolidationLinePrices(quotationCode(row));
    if (lineErr) return lineErr;
    const data = await query(
      `SELECT final_quotation_value FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`,
      [row.current_cycle_id]
    );
    const val = data.rows[0]?.final_quotation_value;
    if (val == null || Number(val) < 0) {
      return fail(400, "VALIDATION_ERROR", "finalQuotationValue is required to complete consolidation.");
    }
  }

  return null;
}

/** Task row for the stage that `moved` just entered; the SLA clock starts on entry. */
function nextTaskCte(taskType, cycleParam, hoursParam) {
  return `next_task AS (
             INSERT INTO quotation_tasks (
               quotation_code, cycle_id, task_type, task_status, sla_duration_hours,
               sla_started_at, sla_deadline_at
             )
             SELECT moved.quotation_code, $${cycleParam}, '${taskType}'::task_type_enum, 'pending'::task_status_enum,
               $${hoursParam}::numeric, now(), now() + ($${hoursParam}::numeric * interval '1 hour')
             FROM moved
             ON CONFLICT (cycle_id, task_type) DO NOTHING
           )`;
}

async function completeTask(event, row, taskType) {
  if (taskType === "director_review") {
    return fail(
      409,
      "VALIDATION_ERROR",
      "Use POST /quotations/{code}/director/decision to approve or reject."
    );
  }

  const stageErr = assertTaskStage(row.workflow_status, taskType);
  if (stageErr) return stageErr;
  const task = await loadTask(row.current_cycle_id, taskType);
  if (!task) return fail(404, "NOT_FOUND", "Task not found.");
  const completedErr = assertTaskNotCompleted(task.task_status);
  if (completedErr) return completedErr;

  const validation = await validateComplete(row, taskType);
  if (validation) return validation;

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
      txn.query(
        `UPDATE quotation_tasks
         SET task_status = 'completed'::task_status_enum,
             completed_at = now(),
             sla_completed_at = now(),
             sla_alert_state = $3::sla_alert_state_enum
         WHERE id = $1 AND cycle_id = $2 AND task_status != 'completed'::task_status_enum
         RETURNING id`,
        [task.id, row.current_cycle_id, alert]
      ),
      txn.query(
        `INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         ) VALUES ($1, $2, $3::workflow_status_enum, $3::workflow_status_enum,
           'task_complete'::workflow_action_type_enum, $4, $5)`,
        [quotationCode(row), row.current_cycle_id, fromStatus, username, role]
      ),
    ];

    if (taskType === "qa_rnd_review") {
      stmts.push(captureCycleRndAttachments(txn, quotationCode(row), row.current_cycle_id, username));
      stmts.push(
        txn.query(
          `WITH moved AS (
             UPDATE quotations q SET
               workflow_status = 'executor_consolidation'::workflow_status_enum
             WHERE q.quotation_code = $1
               AND q.workflow_status = 'qa_rnd_review'::workflow_status_enum
             RETURNING q.quotation_code AS quotation_code
           ),
           ${nextTaskCte("executor_consolidation", 3, 5)}
           INSERT INTO quotation_workflow_events (
             quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
           )
           SELECT $1, $3, 'qa_rnd_review'::workflow_status_enum, 'executor_consolidation'::workflow_status_enum,
             'task_complete'::workflow_action_type_enum, $2, $4
           FROM moved`,
          [quotationCode(row), username, row.current_cycle_id, role, slaHoursForTask("executor_consolidation", row.cycle_type)]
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
            slaHoursForTask(nextTaskType, row.cycle_type),
          ]
        )
      );
    }
    return stmts;
  });

  const taskUpdate = results[1];
  if (!taskUpdate?.rows?.[0]) {
    return fail(409, "CONFLICT", "Task is already completed.");
  }

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

module.exports = { startTask, completeTask, loadTask, STATUS_FOR_TASK };
