import { beforeEach, describe, expect, it, vi } from "vitest";

const apiJsonRequest = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), apiJsonRequest }));

import { listContacts, listSalesRelations } from "./customers";

const make = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: String(from + i) }));

describe("customers api phân trang", () => {
  beforeEach(() => apiJsonRequest.mockReset());

  it("listContacts gộp đủ 120 contact qua 2 trang pageSize=100", async () => {
    apiJsonRequest
      .mockResolvedValueOnce({ contacts: make(100), page: 1, pageSize: 100, total: 120 })
      .mockResolvedValueOnce({ contacts: make(20, 100), page: 2, pageSize: 100, total: 120 });
    const res = await listContacts("KH-000001");
    expect(res.contacts).toHaveLength(120);
    expect(apiJsonRequest).toHaveBeenCalledTimes(2);
    expect(apiJsonRequest.mock.calls[0][0]).toContain("pageSize=100");
    expect(apiJsonRequest.mock.calls[1][0]).toContain("page=2");
  });

  it("listSalesRelations gộp đủ 120 relation qua 2 trang", async () => {
    apiJsonRequest
      .mockResolvedValueOnce({ sales: make(100), total: 120 })
      .mockResolvedValueOnce({ sales: make(20, 100), total: 120 });
    const res = await listSalesRelations("KH-000001");
    expect(res.sales).toHaveLength(120);
    expect(apiJsonRequest).toHaveBeenCalledTimes(2);
  });

  it("một trang đủ thì chỉ gọi một lần", async () => {
    apiJsonRequest.mockResolvedValueOnce({ contacts: make(3), total: 3 });
    expect((await listContacts("KH-000001")).contacts).toHaveLength(3);
    expect(apiJsonRequest).toHaveBeenCalledTimes(1);
  });
});
