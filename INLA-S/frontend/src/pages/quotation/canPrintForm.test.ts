import { describe, expect, it } from "vitest";
import type { QuotationPrintForm, WorkflowStatus } from "../../api/quotations";
import { canPrintForm } from "./canPrintForm";

const STATUSES: WorkflowStatus[] = [
  "draft",
  "cancelled",
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
  "closed",
];

const MATRIX: Record<QuotationPrintForm, Record<WorkflowStatus, boolean>> = {
  sales: {
    draft: false,
    cancelled: false,
    qa_rnd_review: true,
    executor_consolidation: true,
    approved: true,
    rejected: true,
    closed: true,
  },
  qa: {
    draft: false,
    cancelled: false,
    qa_rnd_review: false,
    executor_consolidation: true,
    approved: true,
    rejected: true,
    closed: true,
  },
  rnd: {
    draft: false,
    cancelled: false,
    qa_rnd_review: false,
    executor_consolidation: true,
    approved: true,
    rejected: true,
    closed: true,
  },
};

describe("canPrintForm", () => {
  for (const form of ["sales", "qa", "rnd"] as const) {
    for (const status of STATUSES) {
      it(`${form} × ${status} → ${MATRIX[form][status]}`, () => {
        expect(canPrintForm(form, status)).toBe(MATRIX[form][status]);
      });
    }
  }

  it("thiếu trạng thái → ẩn", () => {
    expect(canPrintForm("sales", undefined)).toBe(false);
    expect(canPrintForm("qa", null)).toBe(false);
  });
});
