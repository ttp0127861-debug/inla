/**
 * Generic "complete task -> next stage" map. Empty since `054`: `qa_rnd_review` and `executor_consolidation`
 * have their own transitions in `tasks.completeTask`; `director_review` decides via `/director/decision`.
 */
const WORKFLOW_BY_TASK_COMPLETE = {};

function taskTypesForStatus(status) {
  if (status === "qa_rnd_review") return ["qa_rnd_review"];
  if (status === "executor_consolidation") return ["executor_consolidation"];
  if (status === "director_review") return ["director_review"];
  return [];
}

function workflowEventInsert(txn, params, idx) {
  const base = idx * 8;
  return txn.query(
    `INSERT INTO quotation_workflow_events (
       quotation_code, cycle_id, from_status, to_status, action_type,
       actor_username, actor_role, action_note
     ) VALUES (
       $${base + 1}, $${base + 2}, $${base + 3}::workflow_status_enum, $${base + 4}::workflow_status_enum,
       $${base + 5}::workflow_action_type_enum, $${base + 6}, $${base + 7}, $${base + 8}
     )`,
    params
  );
}

function statusUpdate(txn, quotationCode, toStatus, params) {
  params.push(toStatus, quotationCode);
  const statusIdx = params.length - 1;
  const codeIdx = params.length;
  return txn.query(
    `UPDATE quotations
     SET workflow_status = $${statusIdx}::workflow_status_enum
     WHERE quotation_code = $${codeIdx}
     RETURNING quotation_code`,
    params
  );
}

module.exports = {
  WORKFLOW_BY_TASK_COMPLETE,
  taskTypesForStatus,
  workflowEventInsert,
  statusUpdate,
};