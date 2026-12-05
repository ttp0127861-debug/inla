import { describe, expect, it } from "vitest";
import { emptyCustomerForm, validateCustomerForm } from "./customerFormShared";

describe("validateCustomerForm website", () => {
  const withSite = (website: string) => validateCustomerForm({ ...emptyCustomerForm, website }).website;
  it("chặn URL không hợp lệ", () => {
    for (const w of ["abc", "ftp://x", "javascript:alert(1)", "   ", "http://"]) expect(withSite(w)).toBeTruthy();
  });
  it("chấp nhận rỗng và http/https", () => {
    for (const w of ["", "https://example.com", "http://a.vn/path"]) expect(withSite(w)).toBeUndefined();
  });
});
