import { describe, expect, it } from "vitest";
import { CustomersApiError, customersErrorMessage } from "./customers";
import { QuotationsApiError, quotationsErrorMessage } from "./quotations";

const FALLBACK = "Dữ liệu đã thay đổi. Vui lòng tải lại.";

const quotation = (message: string) => quotationsErrorMessage(new QuotationsApiError(409, "CONFLICT", message));
const customer = (message: string) => customersErrorMessage(new CustomersApiError(409, "CONFLICT", message));

describe("thông điệp 409 của quotation", () => {
  it.each([
    "A conflicting record already exists.",
    "A re-submit draft cannot be deleted; cancel it instead.",
    "Current cycle was already submitted.",
    "Current cycle was submitted; sales data is locked.",
    "Customer or contact no longer exists.",
    "Data changed while completing the task. Reload and try again.",
    "EXECUTOR attachments can only change while the quotation is in executor_consolidation.",
    "Maximum 5 attachments per line and section.",
    "No workflow cycle.",
    "Only approved or rejected quotations can be closed.",
    "Only draft quotations can be deleted.",
    "Only draft quotations can be updated.",
    "Quotation is already cancelled.",
    "Quotation is closed; attachments cannot be changed.",
    "Quotation is no longer a draft.",
    "Quotation is no longer open for closing.",
    "Quotation is no longer rejected.",
    "Quotation must be in draft to submit.",
    "Quotation status does not allow printing this form.",
    "R&D attachments can only change while the quotation is in qa_rnd_review.",
    "Re-submit is only allowed from a rejected quotation.",
    "Role data is not editable at this workflow stage.",
    "Sales attachments can only change while the quotation is a draft.",
    "Sales can only cancel a re-submit draft; delete a new draft instead.",
    "Sales closing task is not open.",
    "Task is already completed.",
    "Task is completed; role data is read-only.",
    "Task is not active for the current workflow stage.",
    "Task is not open for this workflow stage.",
    "The Sales owner is no longer assigned to this customer.",
    "The source quotation has not completed this step.",
    "Use POST /quotations/{code}/close to close the quotation.",
    "Use POST /quotations/{code}/submit to finish the draft.",
    "clientRequestId is already used.",
  ])("dịch «%s»", (message) => {
    const result = quotation(message);
    expect(result).not.toBe(message);
    expect(result).not.toBe(FALLBACK);
  });

  it("message lạ hoặc rỗng rơi về câu mặc định", () => {
    expect(quotation("Something new.")).toBe(FALLBACK);
    expect(quotation("")).toBe(FALLBACK);
  });

  it("lỗi 500 không lộ tiếng Anh; câu SLA tiếng Việt giữ nguyên", () => {
    expect(quotationsErrorMessage(new QuotationsApiError(500, "INTERNAL_ERROR", "Unexpected error."))).toBe(
      "Không thể hoàn tất thao tác. Vui lòng thử lại.",
    );
    const sla = "Không thể tạo công việc vì cấu hình SLA chưa đầy đủ. Vui lòng liên hệ Quản trị viên.";
    expect(quotationsErrorMessage(new QuotationsApiError(409, "SLA_CONFIGURATION_MISSING", sla))).toBe(sla);
  });
});

describe("thông điệp 409 của customer", () => {
  it.each([
    "A customer with this tax ID (MST) already exists.",
    "Contact is used by a draft quotation; remove or change it on the draft before moving.",
    "Target customer already has a primary contact.",
    "This customer already has a primary contact.",
    "This sales user is already linked to the customer.",
  ])("dịch «%s»", (message) => {
    const result = customer(message);
    expect(result).not.toBe(message);
    expect(result).not.toBe(FALLBACK);
  });

  it("message lạ hoặc rỗng rơi về câu mặc định", () => {
    expect(customer("Something new.")).toBe(FALLBACK);
    expect(customer("")).toBe(FALLBACK);
  });
});
