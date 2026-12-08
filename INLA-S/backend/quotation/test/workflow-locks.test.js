const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assertDraftQuotationEditable,
  assertWorkflowStageForTask,
  assertTaskOpenForPayload,
  assertTaskStage,
  assertTaskNotCompleted,
} = require("../src/lib/workflowLocks");

test("assertDraftQuotationEditable: non-draft", () => {
  const r = assertDraftQuotationEditable("qa_rnd_review", null);
  assert.equal(r.statusCode, 409);
  assert.match(r.body, /Only draft/);
});

test("assertDraftQuotationEditable: submitted cycle lock", () => {
  const r = assertDraftQuotationEditable("draft", "2025-01-01T00:00:00Z");
  assert.equal(r.statusCode, 409);
  assert.match(r.body, /sales data is locked/);
});

test("assertDraftQuotationEditable: ok", () => {
  assert.equal(assertDraftQuotationEditable("draft", null), null);
});

test("assertWorkflowStageForTask: wrong stage", () => {
  const r = assertWorkflowStageForTask("executor_consolidation", "qa_rnd_review");
  assert.equal(r.statusCode, 409);
});

test("assertTaskOpenForPayload: completed task", () => {
  const r = assertTaskOpenForPayload({ task_status: "completed" });
  assert.equal(r.statusCode, 409);
  assert.match(r.body, /read-only/);
});

test("assertTaskStage and assertTaskNotCompleted", () => {
  assert.equal(assertTaskStage("qa_rnd_review", "qa_rnd_review"), null);
  assert.equal(assertTaskStage("draft", "qa_rnd_review")?.statusCode, 409);
  assert.equal(assertTaskNotCompleted("in_progress"), null);
  assert.equal(assertTaskNotCompleted("completed")?.statusCode, 409);
});