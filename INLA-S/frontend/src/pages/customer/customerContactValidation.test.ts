import { describe, expect, it } from "vitest";
import { validateContactForm } from "./customerContactValidation";

describe("validateContactForm email", () => {
  const emailError = (email: string) =>
    validateContactForm({
      fullName: "An", jobTitle: "", department: "", phone: "0900000001", email, notes: "",
    }).email;

  it("sai định dạng báo lỗi ở ô email", () => {
    expect(emailError("an@congty")).toBe("Email không hợp lệ.");
  });

  it("trống hoặc hợp lệ không lỗi", () => {
    expect(emailError("")).toBeUndefined();
    expect(emailError("   ")).toBeUndefined();
    expect(emailError(" an@congty.vn ")).toBeUndefined();
  });

  it("quá 254 ký tự báo lỗi", () => {
    expect(emailError(`${"a".repeat(250)}@x.vn`)).toBe("Tối đa 254 ký tự.");
  });
});
