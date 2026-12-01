const { loadTask } = require("./tasks");
const { assertWorkflowStageForTask, assertTaskOpenForPayload } = require("../lib/workflowLocks");

async function assertRolePayloadEditable(row, taskType) {
  const gate = assertWorkflowStageForTask(row.workflow_status, taskType);
  if (gate) return gate;
  const task = await loadTask(row.current_cycle_id, taskType);
  return assertTaskOpenForPayload(task);
}

module.exports = { assertRolePayloadEditable };