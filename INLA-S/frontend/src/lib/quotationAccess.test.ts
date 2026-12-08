import { describe, expect, it } from "vitest";
import type { AuthUser } from "../auth/cognito";
import type { QuotationDetailResponse, TaskStatus, WorkflowStatus } from "../api/quotations";
import {
  canEditQaRndForm,
  canCloneQuotationFromList,
  canDeleteQuotationDraft,
  canViewQuotationDetail,
  quotationDetailLinkForViewer,
  quotationListLinkTo,
  viewerIsAdmin,
  viewerIsSales,
} from "./quotationAccess";
import { taskTabHref } from "./taskInbox";

function userWith(groups: string[]): AuthUser {
  return {
    email: "sales@example.com",
    username: "sales.user",
    name: "Sales",
    initials: "S",
    groups,
    role: groups[0] ?? "USER",
    level: "",
  };
}

describe("viewerIsSales", () => {
  it("returns false when user is null", () => {
    expect(viewerIsSales(null)).toBe(false);
  });

  it("returns false when user is undefined", () => {
    expect(viewerIsSales(undefined)).toBe(false);
  });

  it("returns false when groups is empty", () => {
    expect(viewerIsSales(userWith([]))).toBe(false);
  });

  it("returns false when groups contain only ADMIN", () => {
    expect(viewerIsSales(userWith(["ADMIN"]))).toBe(false);
  });

  it("returns false when the sales group is not the exact string SALES", () => {
    expect(viewerIsSales(userWith(["sales"]))).toBe(false);
  });

  it("returns true when groups contain only SALES", () => {
    expect(viewerIsSales(userWith(["SALES"]))).toBe(true);
  });

  it("returns true when groups contain both SALES and ADMIN", () => {
    expect(viewerIsSales(userWith(["ADMIN", "SALES"]))).toBe(true);
  });

  it("returns true when groups contain SALES and another role", () => {
    expect(viewerIsSales(userWith(["SALES", "QA"]))).toBe(true);
  });
});

function quote(status: WorkflowStatus, salesOwnerUsername: string) {
  return { workflowStatus: status, salesOwnerUsername };
}

const ownDraft = quote("draft", "sales@example.com");
const otherDraft = quote("draft", "other@example.com");
const otherReview = quote("qa_rnd_review", "other@example.com");

describe("viewerIsAdmin", () => {
  it("returns false when user is missing or has no groups", () => {
    expect(viewerIsAdmin(null)).toBe(false);
    expect(viewerIsAdmin(undefined)).toBe(false);
    expect(viewerIsAdmin(userWith([]))).toBe(false);
  });

  it("returns false when the admin group is not the exact string ADMIN", () => {
    expect(viewerIsAdmin(userWith(["admin"]))).toBe(false);
    expect(viewerIsAdmin(userWith(["SALES"]))).toBe(false);
  });

  it("returns true when groups contain ADMIN, alone or with other groups", () => {
    expect(viewerIsAdmin(userWith(["ADMIN"]))).toBe(true);
    expect(viewerIsAdmin(userWith(["SALES", "ADMIN"]))).toBe(true);
    expect(viewerIsAdmin(userWith(["ADMIN", "QA"]))).toBe(true);
  });
});

describe("canCloneQuotationFromList", () => {
  const submitted = quote("approved", "other@example.com");

  it("hides clone on a draft for SALES and ADMIN", () => {
    expect(canCloneQuotationFromList(ownDraft, userWith(["SALES"]))).toBe(false);
    expect(canCloneQuotationFromList(ownDraft, userWith(["ADMIN"]))).toBe(false);
    expect(canCloneQuotationFromList(ownDraft, userWith(["ADMIN", "SALES"]))).toBe(false);
  });

  it("shows clone on a non-draft when the user has SALES or ADMIN", () => {
    expect(canCloneQuotationFromList(submitted, userWith(["SALES"]))).toBe(true);
    expect(canCloneQuotationFromList(submitted, userWith(["ADMIN"]))).toBe(true);
    expect(canCloneQuotationFromList(submitted, userWith(["QA", "SALES"]))).toBe(true);
    expect(canCloneQuotationFromList(quote("cancelled", "other@example.com"), userWith(["ADMIN"]))).toBe(true);
  });

  it("hides clone when the user is missing or has neither SALES nor ADMIN", () => {
    expect(canCloneQuotationFromList(submitted, null)).toBe(false);
    expect(canCloneQuotationFromList(submitted, userWith(["QA"]))).toBe(false);
    expect(canCloneQuotationFromList(submitted, userWith(["sales"]))).toBe(false);
    expect(canCloneQuotationFromList(submitted, userWith(["admin"]))).toBe(false);
  });
});

describe("canDeleteQuotationDraft", () => {
  it("allows delete only for the SALES owner of a draft", () => {
    expect(canDeleteQuotationDraft(ownDraft, userWith(["SALES"]))).toBe(true);
    expect(canDeleteQuotationDraft(quote("draft", "SALES@example.com"), userWith(["SALES"]))).toBe(true);
    expect(canDeleteQuotationDraft(ownDraft, userWith(["QA", "SALES"]))).toBe(true);
    expect(canDeleteQuotationDraft(ownDraft, userWith(["ADMIN", "SALES"]))).toBe(true);
  });

  it("hides delete for ADMIN without SALES, even when the owner email matches", () => {
    const admin = userWith(["ADMIN"]);
    expect(canDeleteQuotationDraft(quote("draft", admin.email), admin)).toBe(false);
  });

  it("hides delete when the draft belongs to someone else or the group is not exactly SALES", () => {
    expect(canDeleteQuotationDraft(otherDraft, userWith(["SALES"]))).toBe(false);
    expect(canDeleteQuotationDraft(quote("draft", ""), userWith(["SALES"]))).toBe(false);
    expect(canDeleteQuotationDraft(ownDraft, userWith(["sales"]))).toBe(false);
    expect(canDeleteQuotationDraft(ownDraft, null)).toBe(false);
  });

  it("hides delete once the quotation leaves draft", () => {
    for (const status of ["qa_rnd_review", "executor_consolidation", "approved", "rejected", "cancelled"] as const) {
      expect(canDeleteQuotationDraft(quote(status, "sales@example.com"), userWith(["SALES"]))).toBe(false);
      expect(canDeleteQuotationDraft(quote(status, "sales@example.com"), userWith(["ADMIN", "SALES"]))).toBe(false);
    }
  });
});

const nonDraftStatuses = [
  "cancelled",
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
] as const;

const otherViewGroups = ["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"] as const;

describe("canViewQuotationDetail", () => {
  it("returns false when user is missing", () => {
    expect(canViewQuotationDetail(ownDraft, null)).toBe(false);
    expect(canViewQuotationDetail(ownDraft, undefined)).toBe(false);
    expect(canViewQuotationDetail(otherReview, null)).toBe(false);
  });

  it("draft: only the sales owner opens the view shell; other sales, ADMIN and other groups are rejected", () => {
    expect(canViewQuotationDetail(ownDraft, userWith(["SALES"]))).toBe(true);
    expect(canViewQuotationDetail(otherDraft, userWith(["SALES"]))).toBe(false);
    expect(canViewQuotationDetail(ownDraft, userWith(["ADMIN"]))).toBe(false);
    expect(canViewQuotationDetail(otherDraft, userWith(["ADMIN"]))).toBe(false);
    expect(canViewQuotationDetail(ownDraft, userWith(["SALES", "ADMIN"]))).toBe(true);
    expect(canViewQuotationDetail(otherDraft, userWith(["SALES", "ADMIN"]))).toBe(false);
    expect(canViewQuotationDetail(ownDraft, userWith(["SALES", "QA"]))).toBe(true);
    expect(canViewQuotationDetail(otherDraft, userWith(["QA"]))).toBe(false);
  });

  it.each(nonDraftStatuses)("lets the sales owner open their own %s quotation", (status) => {
    expect(canViewQuotationDetail(quote(status, "sales@example.com"), userWith(["SALES"]))).toBe(true);
  });

  it.each(nonDraftStatuses)("blocks sales from another sales user's %s quotation", (status) => {
    expect(canViewQuotationDetail(quote(status, "other@example.com"), userWith(["SALES"]))).toBe(false);
  });

  it.each(otherViewGroups)("lets %s open a non-draft of any sales user and still blocks a draft", (group) => {
    const user = userWith([group]);
    for (const status of nonDraftStatuses) {
      expect(canViewQuotationDetail(quote(status, "other@example.com"), user)).toBe(true);
      expect(canViewQuotationDetail(quote(status, "sales@example.com"), user)).toBe(true);
    }
    expect(canViewQuotationDetail(otherDraft, user)).toBe(false);
  });

  it("unions SALES with another viewing group on non-drafts; drafts stay owner-only", () => {
    const user = userWith(["SALES", "QA"]);
    expect(canViewQuotationDetail(quote("approved", "sales@example.com"), user)).toBe(true);
    expect(canViewQuotationDetail(otherReview, user)).toBe(true);
    expect(canViewQuotationDetail(ownDraft, user)).toBe(true);
    expect(canViewQuotationDetail(otherDraft, user)).toBe(false);
  });

  it("returns false when the user has no viewing group", () => {
    expect(canViewQuotationDetail(otherReview, userWith([]))).toBe(false);
    expect(canViewQuotationDetail(quote("approved", "sales@example.com"), userWith([]))).toBe(false);
  });
});

describe("quotationDetailLinkForViewer", () => {
  const code = "QUO-260101-963-01";

  it("returns the view path when user is missing", () => {
    expect(quotationDetailLinkForViewer(code, otherReview, null)).toBe("/quotations/QUO-260101-963-01");
  });

  it("sends QA and R&D on qa_rnd_review to the qa tab", () => {
    expect(quotationDetailLinkForViewer(code, otherReview, userWith(["QA"]))).toBe("/quotations/QUO-260101-963-01/qa");
    expect(quotationDetailLinkForViewer(code, otherReview, userWith(["R&D"]))).toBe("/quotations/QUO-260101-963-01/qa");
  });

  it("sends EXECUTOR on executor_consolidation to consolidation", () => {
    expect(
      quotationDetailLinkForViewer(code, quote("executor_consolidation", "other@example.com"), userWith(["EXECUTOR"])),
    ).toBe("/quotations/QUO-260101-963-01/consolidation");
  });

  it("sends DIRECTOR and ACCOUNTING (read-only) to the view path for every status", () => {
    for (const status of nonDraftStatuses) {
      for (const group of ["DIRECTOR", "ACCOUNTING"]) {
        expect(quotationDetailLinkForViewer(code, quote(status, "other@example.com"), userWith([group]))).toBe(
          "/quotations/QUO-260101-963-01",
        );
      }
    }
  });

  it("sends the sales owner of a draft to edit", () => {
    expect(quotationDetailLinkForViewer(code, ownDraft, userWith(["SALES"]))).toBe("/quotations/QUO-260101-963-01/edit");
  });

  it("QUO-13: Sales chủ báo giá approved / rejected (task sales_closing) → tab Kết quả, cùng đích với màn Công việc", () => {
    for (const status of ["approved", "rejected"] as const) {
      const own = quote(status, "sales@example.com");
      expect(quotationDetailLinkForViewer(code, own, userWith(["SALES"]))).toBe("/quotations/QUO-260101-963-01/closing");
      expect(quotationListLinkTo(code, own, userWith(["SALES"]))).toBe(taskTabHref(code, "sales_closing"));
    }
  });

  it("QUO-13: Sales không phải chủ, báo giá closed, hoặc role khác → không vào tab Kết quả", () => {
    expect(quotationDetailLinkForViewer(code, quote("approved", "other@example.com"), userWith(["SALES"]))).toBe(
      "/quotations/QUO-260101-963-01",
    );
    expect(quotationDetailLinkForViewer(code, quote("closed", "sales@example.com"), userWith(["SALES"]))).toBe(
      "/quotations/QUO-260101-963-01",
    );
    for (const group of ["DIRECTOR", "ACCOUNTING", "EXECUTOR", "QA"]) {
      expect(quotationDetailLinkForViewer(code, quote("approved", "sales@example.com"), userWith([group]))).toBe(
        "/quotations/QUO-260101-963-01",
      );
    }
  });
});

function qaRndDetail(status: WorkflowStatus, taskStatus: TaskStatus | null): QuotationDetailResponse {
  const tasks =
    taskStatus == null
      ? []
      : [{ id: "t1", quotationId: "q1", cycleId: "c1", taskType: "qa_rnd_review" as const, taskStatus }];
  return { quotation: { workflowStatus: status }, tasks } as unknown as QuotationDetailResponse;
}

describe("canEditQaRndForm", () => {
  it("QA và R&D sửa được khi báo giá ở qa_rnd_review, task chung ở trạng thái nào cũng được", () => {
    for (const taskStatus of ["pending", "in_progress", "completed", null] as const) {
      expect(canEditQaRndForm(qaRndDetail("qa_rnd_review", taskStatus), userWith(["QA"]), "QA")).toBe(true);
      expect(canEditQaRndForm(qaRndDetail("qa_rnd_review", taskStatus), userWith(["R&D"]), "R&D")).toBe(true);
    }
  });

  it("ngoài qa_rnd_review thì không sửa được", () => {
    for (const status of ["draft", "executor_consolidation", "approved"] as const) {
      expect(canEditQaRndForm(qaRndDetail(status, "in_progress"), userWith(["QA"]), "QA")).toBe(false);
      expect(canEditQaRndForm(qaRndDetail(status, "in_progress"), userWith(["R&D"]), "R&D")).toBe(false);
    }
  });

  it("sai role hoặc ADMIN thì không sửa được", () => {
    const detail = qaRndDetail("qa_rnd_review", "in_progress");
    expect(canEditQaRndForm(detail, userWith(["QA"]), "R&D")).toBe(false);
    expect(canEditQaRndForm(detail, userWith(["R&D"]), "QA")).toBe(false);
    expect(canEditQaRndForm(detail, userWith(["ADMIN"]), "QA")).toBe(false);
  });
});
