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

module.exports = { assertRolePayloadEditable };
