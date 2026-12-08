import { beforeEach, describe, expect, it, vi } from "vitest";

const apiJsonRequest = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), apiJsonRequest }));

import { listAllUsers } from "./users";

const make = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ username: `u${from + i}` }));

describe("users api phân trang", () => {
  beforeEach(() => apiJsonRequest.mockReset());

  it("listAllUsers gộp đủ 120 user qua 2 trang pageSize=100", async () => {
    apiJsonRequest
      .mockResolvedValueOnce({ users: make(100), page: 1, pageSize: 100, total: 120 })
      .mockResolvedValueOnce({ users: make(20, 100), page: 2, pageSize: 100, total: 120 });
    const res = await listAllUsers({ enabled: true });
    expect(res.users).toHaveLength(120);
    expect(res.total).toBe(120);
    expect(apiJsonRequest).toHaveBeenCalledTimes(2);
    expect(apiJsonRequest.mock.calls[0][0]).toContain("pageSize=100");
    expect(apiJsonRequest.mock.calls[0][0]).toContain("enabled=true");
    expect(apiJsonRequest.mock.calls[1][0]).toContain("page=2");
  });
});
