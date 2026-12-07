/**
 * SLA duration snapshot (hours, 24/7).
 * NEW: QA + R&D shared task 5h, consolidation 2h, director 2h.
 * RE_SUBMIT: 2h each (RES-011 baseline).
 * QA and R&D share one task `qa_rnd_review` (migration 051); the admin SLA mock in
 * frontend AdminPages still shows the old QA 4h / R&D 5h rows.
 */
const NEW_HOURS = {
  qa_rnd_review: 5,
  executor_consolidation: 2,
  director_review: 2,
};

const RESUBMIT_HOURS = {
  qa_rnd_review: 2,
  executor_consolidation: 2,
  director_review: 2,
};

const TASK_TYPES = [
  "qa_rnd_review",
  "executor_consolidation",
  "director_review",
];

/** Created `in_progress` when Sales submits; task and SLA clock start at submit time. */
const SUBMIT_TASK_TYPES = ["qa_rnd_review"];

function slaHoursForTask(taskType, cycleType) {
  const table = cycleType === "re_submit" ? RESUBMIT_HOURS : NEW_HOURS;
  return table[taskType] ?? 2;
}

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
  if (elapsed >= total * 0.5) return "warning";
  return "normal";
}

module.exports = {
  slaHoursForTask,
  TASK_TYPES,
  SUBMIT_TASK_TYPES,
  computeSlaAlertState,
  NEW_HOURS,
  RESUBMIT_HOURS,
};
