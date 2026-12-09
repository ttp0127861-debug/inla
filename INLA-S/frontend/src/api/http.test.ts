import { beforeEach, describe, expect, it, vi } from "vitest";

const accessToken = vi.hoisted(() => vi.fn());
const triggerUnauthorized = vi.hoisted(() => vi.fn());
const triggerForbidden = vi.hoisted(() => vi.fn());
vi.mock("../auth/cognito", () => ({ accessToken }));
vi.mock("../auth/sessionPolicy", () => ({ triggerUnauthorized, triggerForbidden }));

import { apiJsonRequest, HttpRequestError } from "./http";

const reply = (status: number, body?: unknown) =>
  vi.fn().mockImplementation(async () => new Response(body === undefined ? "" : JSON.stringify(body), { status }));

describe("apiJsonRequest — lỗi phiên và mạng", () => {
  beforeEach(() => {
    accessToken.mockReset().mockResolvedValue("tok");
    triggerUnauthorized.mockReset();
    triggerForbidden.mockReset();
  });

  it("401 (SS-H4): gọi đăng xuất qua triggerUnauthorized và ném HttpRequestError 401", async () => {
    vi.stubGlobal("fetch", reply(401, { message: "Unauthorized" }));
    await expect(apiJsonRequest("/x")).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    expect(triggerUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("mã UNAUTHORIZED trong body dù status khác 401 cũng đăng xuất", async () => {
    vi.stubGlobal("fetch", reply(400, { error: { code: "UNAUTHORIZED", message: "hết hạn" } }));
    await expect(apiJsonRequest("/x")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(triggerUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("không lấy được access token: đăng xuất và không gọi fetch", async () => {
    accessToken.mockRejectedValue(new Error("no session"));
    const fetchMock = reply(200, {});
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiJsonRequest("/x")).rejects.toMatchObject({ status: 401 });
    expect(triggerUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("403 điều hướng forbidden; redirectOnForbidden:false thì không", async () => {
    vi.stubGlobal("fetch", reply(403, { error: { code: "FORBIDDEN", message: "no" } }));
    await expect(apiJsonRequest("/x")).rejects.toMatchObject({ status: 403 });
    expect(triggerForbidden).toHaveBeenCalledTimes(1);
    await expect(apiJsonRequest("/x", { redirectOnForbidden: false })).rejects.toMatchObject({ status: 403 });
    expect(triggerForbidden).toHaveBeenCalledTimes(1);
  });

  it("mất mạng (SS-H5): fetch ném lỗi → HttpRequestError status 0 NETWORK, không đăng xuất", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await apiJsonRequest("/x").catch((e) => e);
    expect(err).toBeInstanceOf(HttpRequestError);
    expect(err).toMatchObject({ status: 0, code: "NETWORK" });
    expect(triggerUnauthorized).not.toHaveBeenCalled();
  });

  it("500 giữ mã và message của server", async () => {
    vi.stubGlobal("fetch", reply(500, { error: { code: "INTERNAL", message: "Internal error" } }));
    await expect(apiJsonRequest("/x")).rejects.toMatchObject({ status: 500, code: "INTERNAL", message: "Internal error" });
  });
});
