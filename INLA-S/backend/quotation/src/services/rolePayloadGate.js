const { runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { loadTask } = require("./tasks");
const { assertWorkflowStageForTask, assertTaskOpenForPayload } = require("../lib/workflowLocks");

/**
 * QA and R&D data under the shared task `qa_rnd_review` are editable whenever the quotation is in
 * `qa_rnd_review`, whatever the task status. Later stages still need their task open.
 */
async function assertRolePayloadEditable(row, taskType) {
  const gate = assertWorkflowStageForTask(row.workflow_status, taskType);
  if (gate) return gate;
  if (taskType === "qa_rnd_review") return null;
  const task = await loadTask(row.current_cycle_id, taskType);
  return assertTaskOpenForPayload(task);
}

/** Bước còn mở (`$codeParam` = quotation_code): đúng trạng thái; EXECUTOR thêm task chưa `completed`. */
function openStageFromSql(taskType, codeParam = 1) {
  const taskOpen =
    taskType === "qa_rnd_review"
      ? ""
      : ` AND EXISTS (
          SELECT 1 FROM quotation_tasks t
          WHERE t.cycle_id = q.current_cycle_id AND t.task_type = '${taskType}'::task_type_enum
            AND t.task_status != 'completed'::task_status_enum
        )`;
  return `FROM quotations q
    WHERE q.quotation_code = $${codeParam} AND q.workflow_status = '${taskType}'::workflow_status_enum${taskOpen}`;
}

/** Điều kiện gắn vào mọi UPDATE dữ liệu role (`$codeParam` = quotation_code). */
function openStageGuardSql(taskType, codeParam) {
  return `EXISTS (SELECT 1 ${openStageFromSql(taskType, codeParam)})`;
}

/**
 * Lưu dữ liệu role trong một transaction. Câu đầu khóa dòng `quotations` (Hoàn thành cũng khóa dòng này), nên
 * lưu và Hoàn thành không xen nhau. Bước đã đóng sau cổng đầu → không câu UPDATE nào đổi dòng, trả 409.
 */
async function saveInOpenStage(event, code, taskType, statements) {
  const results = await runWithRequestContext(event, (txn) => [
    txn.query(`SELECT q.quotation_code ${openStageFromSql(taskType)} FOR UPDATE OF q`, [code]),
    ...statements(txn),
  ]);
  if (!results[0]?.rows?.[0]) {
    return fail(409, "CONFLICT", "Role data is not editable at this workflow stage.");
  }
  return null;
}

module.exports = { assertRolePayloadEditable, openStageGuardSql, saveInOpenStage };
