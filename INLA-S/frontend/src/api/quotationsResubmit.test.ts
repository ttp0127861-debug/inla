import { beforeEach, describe, expect, it, vi } from "vitest";

const apiJsonRequest = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), apiJsonRequest }));

import { HttpRequestError } from "./http";
import { prepareResubmit, QuotationsApiError } from "./quotations";

describe("prepareResubmit", () => {
  beforeEach(() => apiJsonRequest.mockReset());

  it("POST /quotations/{code}/resubmit/prepare kèm resubmitReason (bắt buộc theo openapi)", async () => {
    apiJsonRequest.mockResolvedValueOnce({ quotation: { code: "A/B" } });
    await prepareResubmit("A/B", "Khách đổi giấy");
    const [path, init] = apiJsonRequest.mock.calls[0];
    expect(path).toBe("/quotations/A%2FB/resubmit/prepare");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ resubmitReason: "Khách đổi giấy" });
  });

  it("409 thành QuotationsApiError", async () => {
    apiJsonRequest.mockRejectedValueOnce(new HttpRequestError(409, "CONFLICT", "Re-submit is only allowed from a rejected quotation."));
    await expect(prepareResubmit("QUO-261201-963-001", "x")).rejects.toBeInstanceOf(QuotationsApiError);
  });
});
