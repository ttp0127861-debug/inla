import { describe, expect, it } from "vitest";
import { customerNotAssignedToastMessage, isCustomerNotAssignedError, QuotationsApiError, quotationsErrorMessage } from "./quotations";

describe("quotationsErrorMessage draft format", () => {
  it("translates invalid lineItems format message", () => {
    const err = new QuotationsApiError(400, "VALIDATION_ERROR", "Invalid lineItems[2].quantity.");
    expect(quotationsErrorMessage(err)).toBe("Dữ liệu dòng 3 không hợp lệ (SL).");
  });
});

describe("CUSTOMER_NOT_ASSIGNED", () => {
  const err = new QuotationsApiError(400, "CUSTOMER_NOT_ASSIGNED", "Customer not found or not assigned to you.");

  it("nhận diện theo mã, không theo message", () => {
    expect(isCustomerNotAssignedError(err)).toBe(true);
    expect(isCustomerNotAssignedError(new QuotationsApiError(400, "VALIDATION_ERROR", "Customer not found or not assigned to you."))).toBe(false);
    expect(isCustomerNotAssignedError(new Error("x"))).toBe(false);
  });

  it("toast có tên khách; thiếu tên thì bỏ tên", () => {
    expect(customerNotAssignedToastMessage("Công ty A")).toBe("Khách hàng Công ty A đã không gán cho bạn. Liên hệ admin để biết chi tiết.");
    expect(customerNotAssignedToastMessage("  ")).toBe("Khách hàng đã không gán cho bạn. Liên hệ admin để biết chi tiết.");
    expect(customerNotAssignedToastMessage(undefined)).toBe("Khách hàng đã không gán cho bạn. Liên hệ admin để biết chi tiết.");
  });

  it("thông báo chung (hàng đợi Lưu nháp) dịch sang tiếng Việt", () => {
    expect(quotationsErrorMessage(err)).toBe("Khách hàng không tồn tại hoặc không thuộc phạm vi Sales của bạn.");
  });
});
