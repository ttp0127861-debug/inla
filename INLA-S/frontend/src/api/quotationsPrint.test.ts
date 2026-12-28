import { beforeEach, describe, expect, it, vi } from "vitest";

const apiJsonRequest = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), apiJsonRequest }));

import { HttpRequestError } from "./http";
import { printQuotationForm, QuotationsApiError, quotationsErrorMessage } from "./quotations";

describe("printQuotationForm", () => {
  beforeEach(() => apiJsonRequest.mockReset());

  it.each(["sales", "qa", "rnd"] as const)("POST /quotations/{code}/print với body { form: %s }", async (form) => {
    apiJsonRequest.mockResolvedValueOnce({ url: "https://s3.example/x.pdf", fileName: "x.pdf" });
    const res = await printQuotationForm("QUO-261207-001-01", form);
    expect(res).toEqual({ url: "https://s3.example/x.pdf", fileName: "x.pdf" });
    expect(apiJsonRequest).toHaveBeenCalledTimes(1);
    const [path, init] = apiJsonRequest.mock.calls[0];
    expect(path).toBe("/quotations/QUO-261207-001-01/print");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ form });
  });

  it("mã báo giá được encode trong path", async () => {
    apiJsonRequest.mockResolvedValueOnce({ url: "u", fileName: "f.pdf" });
    await printQuotationForm("A/B", "qa");
    expect(apiJsonRequest.mock.calls[0][0]).toBe("/quotations/A%2FB/print");
  });

  it("lỗi HTTP thành QuotationsApiError, thông báo qua quotationsErrorMessage; không retry", async () => {
    apiJsonRequest.mockRejectedValueOnce(new HttpRequestError(409, "CONFLICT", "Quotation status does not allow printing this form."));
    const err = await printQuotationForm("Q1", "sales").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(QuotationsApiError);
    expect(quotationsErrorMessage(err)).toBe("Trạng thái báo giá hiện tại không cho in biểu mẫu này.");
    expect(apiJsonRequest).toHaveBeenCalledTimes(1);
  });
});
