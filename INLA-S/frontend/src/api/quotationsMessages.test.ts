import { describe, expect, it } from "vitest";
import { QuotationsApiError, quotationsErrorMessage } from "./quotations";

describe("quotationsErrorMessage draft format", () => {
  it("translates invalid lineItems format message", () => {
    const err = new QuotationsApiError(400, "VALIDATION_ERROR", "Invalid lineItems[2].quantity.");
    expect(quotationsErrorMessage(err)).toBe("Dữ liệu dòng 3 không hợp lệ (SL).");
  });
});
