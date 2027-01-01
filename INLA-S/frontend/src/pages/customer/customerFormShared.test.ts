import { describe, expect, it } from "vitest";
import {
  buildCustomerPayload,
  contactPayloadFromRow,
  emptyCustomerForm,
  newInlineContactRow,
  validateCustomerForm,
} from "./customerFormShared";

describe("buildCustomerPayload email", () => {
  it("email toàn dấu cách thành null", () => {
    expect(buildCustomerPayload({ ...emptyCustomerForm, email: "   " }).email).toBeNull();
  });
  it("email có khoảng trắng đầu/cuối được trim", () => {
    expect(buildCustomerPayload({ ...emptyCustomerForm, email: " a@b.com " }).email).toBe("a@b.com");
  });
});

describe("validateCustomerForm website", () => {
  const withSite = (website: string) => validateCustomerForm({ ...emptyCustomerForm, website }).website;
  it("chặn URL không hợp lệ", () => {
    for (const w of ["abc", "ftp://x", "javascript:alert(1)", "   ", "http://"]) expect(withSite(w)).toBeTruthy();
  });
  it("chấp nhận rỗng và http/https", () => {
    for (const w of ["", "https://example.com", "http://a.vn/path"]) expect(withSite(w)).toBeUndefined();
  });
});

describe("validateCustomerForm email", () => {
  const withEmail = (email: string) => validateCustomerForm({ ...emptyCustomerForm, email }).email;
  const long = (n: number) => `${"a".repeat(n - 6)}@b.com`;
  it("giới hạn 254 ký tự sau trim", () => {
    expect(withEmail(long(254))).toBeUndefined();
    expect(withEmail(` ${long(254)} `)).toBeUndefined();
    expect(withEmail(long(255))).toBe("Tối đa 254 ký tự.");
  });
  it("báo lỗi sai định dạng, chấp nhận rỗng", () => {
    expect(withEmail("not-an-email")).toBe("Email không hợp lệ.");
    expect(withEmail("   ")).toBeUndefined();
  });
});

describe("validateCustomerForm province", () => {
  const withProvince = (province: string) => validateCustomerForm({ ...emptyCustomerForm, province }).province;
  it("chặn giá trị ngoài danh mục", () => {
    for (const p of ["TP HCM", "Hồ Chí Minh"]) expect(withProvince(p)).toBe("Chọn Tỉnh/Thành phố trong danh sách.");
  });
  it("chấp nhận tên trong danh mục, báo riêng khi rỗng", () => {
    expect(withProvince(" TP. Hồ Chí Minh ")).toBeUndefined();
    expect(withProvince("   ")).toBe("Nhập Tỉnh/Thành phố.");
  });
});

describe("contactPayloadFromRow email", () => {
  const payloadEmail = (email: string) => contactPayloadFromRow({ ...newInlineContactRow(true), email }).email;
  it("email toàn dấu cách thành null", () => {
    expect(payloadEmail("   ")).toBeNull();
  });
  it("email có khoảng trắng đầu/cuối được trim", () => {
    expect(payloadEmail(" a@b.com ")).toBe("a@b.com");
  });
});
