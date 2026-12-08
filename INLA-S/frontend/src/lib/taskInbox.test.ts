import { describe, expect, it } from "vitest";
import type { QuotationTask, TaskInboxItem } from "../api/quotations";
import { activeSlaTask } from "./quotationLabels";
import { mapTaskInboxItem, taskTabHref } from "./taskInbox";

const quotation = {
  code: "QUO-261208-963-01",
  salesOwnerUsername: "sales@example.com",
  workflowStatus: "closed",
  businessOutcome: "won",
  currentCycleType: "new",
  customerName: "Khách",
  createdAt: "2026-12-08T00:00:00.000Z",
} as unknown as TaskInboxItem["quotation"];

function task(extra: Partial<QuotationTask>): QuotationTask {
  return {
    id: "t1",
    taskType: "qa_rnd_review",
    taskStatus: "in_progress",
    slaDeadlineAt: null,
    slaAlertState: "normal",
    ...extra,
  } as QuotationTask;
}

describe("mapTaskInboxItem", () => {
  it("maps a quotation without task (ACCOUNTING, DIRECTOR, ADMIN) to a row with «—» and no SLA", () => {
    const row = mapTaskInboxItem({ quotation, task: null });
    expect(row).toMatchObject({
      quotationCode: "QUO-261208-963-01",
      workflowStatus: "closed",
      stepLabel: "—",
      deadlineLabel: "—",
      slaState: "normal",
      hasSla: false,
      actionHref: "/quotations/QUO-261208-963-01",
    });
  });

  it("maps sales_draft to «Soạn nháp», edit page, no SLA", () => {
    const row = mapTaskInboxItem({ quotation, task: task({ taskType: "sales_draft" }) });
    expect(row.stepLabel).toBe("Soạn nháp");
    expect(row.actionHref).toBe("/quotations/QUO-261208-963-01/edit");
    expect(row.deadlineLabel).toBe("—");
    expect(row.hasSla).toBe(false);
  });

  it("keeps SLA for workflow tasks", () => {
    const row = mapTaskInboxItem({
      quotation,
      task: task({ taskType: "sales_closing", slaAlertState: "overdue", slaDeadlineAt: "2026-12-08T02:00:00.000Z" }),
    });
    expect(row.hasSla).toBe(true);
    expect(row.slaState).toBe("overdue");
    expect(row.actionHref).toBe("/quotations/QUO-261208-963-01/closing");
  });
});

describe("activeSlaTask", () => {
  it("ignores sales_draft, so a draft shows no SLA indicator", () => {
    expect(activeSlaTask([task({ taskType: "sales_draft" })])).toBeNull();
  });

  it("picks the open workflow task over a completed sales_draft", () => {
    const qa = task({ taskType: "qa_rnd_review", slaAlertState: "warning" });
    expect(activeSlaTask([task({ taskType: "sales_draft", taskStatus: "completed" }), qa])).toBe(qa);
  });
});

describe("taskTabHref", () => {
  const code = "QUO-260101-963-01";

  it("sends the shared QA + R&D task to the qa tab", () => {
    expect(taskTabHref(code, "qa_rnd_review")).toBe("/quotations/QUO-260101-963-01/qa");
  });

  it("sends executor_consolidation to consolidation", () => {
    expect(taskTabHref(code, "executor_consolidation")).toBe("/quotations/QUO-260101-963-01/consolidation");
  });

  it("sends sales_closing to closing and sales_draft to the draft edit page", () => {
    expect(taskTabHref(code, "sales_closing")).toBe("/quotations/QUO-260101-963-01/closing");
    expect(taskTabHref(code, "sales_draft")).toBe("/quotations/QUO-260101-963-01/edit");
  });
});
