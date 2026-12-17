import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";

const apiJsonRequest = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), apiJsonRequest }));

import { HttpRequestError } from "./http";
import { cloneQuotation, getCloneOptions, QuotationsApiError } from "./quotations";

const CODE = "QUO-261201-963-001";
const UUID = "11111111-1111-4111-8111-111111111111";
const TS = "2026-12-17T07:00:00.000Z";

/** Response 201 mô phỏng, khớp QuotationDetailResponse trong openapi (kiểm bằng contract.mjs validate). */
export const cloneResponseFixture = {
  quotation: {
    id: UUID,
    code: "QUO-261217-111-002",
    salesOwnerUsername: "sales1",
    customerId: UUID,
    customerCode: "KH001",
    customerName: "Khách A",
    contactId: UUID,
    contactFullName: "Người liên hệ",
    customerSnapshotId: UUID,
    contactSnapshotId: UUID,
    clonedFromSnapshotId: UUID,
    clonedFromCode: "QUO-261201-963-001",
    workflowStatus: "draft",
    businessOutcome: "not_updated",
    currentCycleId: UUID,
    currentCycleNumber: 1,
    currentCycleType: "new",
    createdAt: TS,
    createdBy: "sales1",
    cancelledAt: null,
    cancelledBy: null,
  },
  currentCycle: { id: UUID, quotationId: UUID, cycleNumber: 1, cycleType: "new", createdAt: TS },
  lineItems: [],
  tasks: [],
};

beforeEach(() => apiJsonRequest.mockReset());

describe("cloneQuotation (api/quotations)", () => {
  it("F-020 POST /quotations/<mã>/clone với body {} khi không truyền tham số", async () => {
    apiJsonRequest.mockResolvedValue(cloneResponseFixture);
    const res = await cloneQuotation(CODE);
    expect(apiJsonRequest).toHaveBeenCalledTimes(1);
    expect(apiJsonRequest).toHaveBeenCalledWith(`/quotations/${CODE}/clone`, { method: "POST", body: "{}" });
    expect(res).toBe(cloneResponseFixture);
  });

  it("F-021 ADMIN: body có copyThroughStep được serialize đúng", async () => {
    apiJsonRequest.mockResolvedValue(cloneResponseFixture);
    await cloneQuotation(CODE, { copyThroughStep: "qa_rnd" });
    const init = apiJsonRequest.mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ copyThroughStep: "qa_rnd" });
  });

  it.each([
    [400, "VALIDATION_ERROR"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [409, "CONFLICT"],
    [500, "INTERNAL_ERROR"],
  ])("F-022 lỗi HTTP %s lan ra thành QuotationsApiError giữ status và code", async (status, code) => {
    apiJsonRequest.mockRejectedValue(new HttpRequestError(status, code, "msg"));
    const err = await cloneQuotation(CODE).catch((e) => e);
    expect(err).toBeInstanceOf(QuotationsApiError);
    expect(err.status).toBe(status);
    expect(err.code).toBe(code);
    expect(err.message).toBe("msg");
  });

  it("F-022 lỗi mạng đổi sang thông điệp tiếng Việt; lỗi lạ giữ nguyên", async () => {
    apiJsonRequest.mockRejectedValueOnce(new HttpRequestError(0, "NETWORK", "fetch failed"));
    await expect(cloneQuotation(CODE)).rejects.toMatchObject({ code: "NETWORK", message: "Không kết nối được máy chủ báo giá." });
    const odd = new TypeError("lạ");
    apiJsonRequest.mockRejectedValueOnce(odd);
    await expect(cloneQuotation(CODE)).rejects.toBe(odd);
  });

  it("F-023 mã báo giá được mã hóa an toàn trong URL", async () => {
    apiJsonRequest.mockResolvedValue(cloneResponseFixture);
    await cloneQuotation("A/B?x#y");
    expect(apiJsonRequest.mock.calls[0][0]).toBe("/quotations/A%2FB%3Fx%23y/clone");
  });

  it("F-024 fixture response 201 xuất ra JSON để kiểm hợp đồng (contract.mjs validate)", () => {
    const out = process.env.CLONE_FIXTURE_OUT;
    if (out) writeFileSync(out, JSON.stringify(cloneResponseFixture));
    expect(cloneResponseFixture.quotation.workflowStatus).toBe("draft");
    expect(cloneResponseFixture.quotation.clonedFromSnapshotId).toBeTruthy();
    expect(cloneResponseFixture.quotation.clonedFromCode).toBe(CODE);
  });
});

describe("getCloneOptions (api/quotations)", () => {
  it("F-025 GET /quotations/<mã>/clone-options, trả danh sách bước", async () => {
    const body = { steps: [{ step: "sales_draft", resultStatus: "draft" }, { step: "executor", resultStatus: "approved" }] };
    apiJsonRequest.mockResolvedValue(body);
    const res = await getCloneOptions(CODE);
    expect(apiJsonRequest).toHaveBeenCalledWith(`/quotations/${CODE}/clone-options`, undefined);
    expect(res).toBe(body);
  });

  it("F-025 mã báo giá được mã hóa trong URL", async () => {
    apiJsonRequest.mockResolvedValue({ steps: [] });
    await getCloneOptions("A/B");
    expect(apiJsonRequest.mock.calls[0][0]).toBe("/quotations/A%2FB/clone-options");
  });

  it.each([[401, "UNAUTHORIZED"], [403, "FORBIDDEN"], [404, "NOT_FOUND"], [500, "INTERNAL_ERROR"]])(
    "F-026 lỗi HTTP %s thành QuotationsApiError giữ status và code",
    async (status, code) => {
      apiJsonRequest.mockRejectedValue(new HttpRequestError(status, code, "msg"));
      const err = await getCloneOptions(CODE).catch((e) => e);
      expect(err).toBeInstanceOf(QuotationsApiError);
      expect(err.status).toBe(status);
      expect(err.code).toBe(code);
    },
  );
});
