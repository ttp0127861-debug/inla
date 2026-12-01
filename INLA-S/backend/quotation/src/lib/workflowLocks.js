const { fail } = require("./http");

const STATUS_FOR_TASK = {
  qa_review: "qa_rnd_review",
  rnd_review: "qa_rnd_review",
  executor_consolidation: "executor_consolidation",
  accounting_review: "accounting_review",
  director_review: "director_review",
};

/** Draft PUT guard (cycle submit lock). */
function assertDraftQuotationEditable(workflowStatus, cycleSubmittedAt) {
  if (workflowStatus !== "draft") {
    return fail(409, "CONFLICT", "Only draft quotations can be updated.");
  }
  if (cycleSubmittedAt) {
    return fail(409, "CONFLICT", "Current cycle was submitted; sales data is locked.");
  }
  return null;
}

function assertWorkflowStageForTask(workflowStatus, taskType) {
  const expected = STATUS_FOR_TASK[taskType];
  if (!expected || expected !== workflowStatus) {
    return fail(409, "CONFLICT", "Role data is not editable at this workflow stage.");
  }
  return null;
}

function assertTaskOpenForPayload(taskRow) {
  if (!taskRow) {
    return fail(409, "CONFLICT", "Task is not open for this workflow stage.");
  }
  if (taskRow.task_status === "completed") {
    return fail(409, "CONFLICT", "Task is completed; role data is read-only.");
  }
  return null;
}

function assertTaskStage(workflowStatus, taskType) {
  const expected = STATUS_FOR_TASK[taskType];
  if (!expected || expected !== workflowStatus) {
    return fail(409, "CONFLICT", "Task is not active for the current workflow stage.");
  }
  return null;
}

function assertTaskNotCompleted(taskStatus) {
  if (taskStatus === "completed") {
    return fail(409, "CONFLICT", "Task is already completed.");
  }
  return null;
}

module.exports = {
  STATUS_FOR_TASK,
  assertDraftQuotationEditable,
  assertWorkflowStageForTask,
  assertTaskOpenForPayload,
  assertTaskStage,
  assertTaskNotCompleted,
};