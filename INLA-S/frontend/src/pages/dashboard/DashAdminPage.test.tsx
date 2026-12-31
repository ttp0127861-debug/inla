import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashAdminPage } from "./DashboardPages";

const listUsers = vi.hoisted(() => vi.fn());
const listCustomers = vi.hoisted(() => vi.fn());
const listQuotations = vi.hoisted(() => vi.fn());
const listTaskInbox = vi.hoisted(() => vi.fn());

vi.mock("../../api/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/users")>();
  return { ...actual, listUsers: (params: unknown) => listUsers(params) };
});

vi.mock("../../api/customers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/customers")>();
  return { ...actual, listCustomers: (params: unknown) => listCustomers(params) };
});

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return { ...actual, listQuotations: (params: unknown) => listQuotations(params),
    listTaskInbox: (params: unknown) => listTaskInbox(params),
  };
});

const BUTTONS = ["Quản lý người dùng", "Mở cấu hình SLA", "Danh sách báo giá", "Danh sách khách hàng"] as const;

const API_CARD_LABELS = ["Tài khoản đang hoạt động", "Tổng số báo giá trên hệ thống", "Tổng số khách hàng"] as const;

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderAdmin() {
  render(
    <MemoryRouter>
      <DashAdminPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  listUsers.mockReset();
  listCustomers.mockReset();
  listQuotations.mockReset();
  listTaskInbox.mockReset();
});

describe("DashAdminPage loading", () => {
  it("shows buttons and labels while API numbers shimmer", async () => {
    const users = deferred<{ total: number }>();
    const customers = deferred<{ total: number }>();
    const quotations = deferred<{ total: number }>();
    listUsers.mockReturnValue(users.promise);
    listCustomers.mockReturnValue(customers.promise);
    listQuotations.mockReturnValue(quotations.promise);
    listTaskInbox.mockResolvedValue({ tasks: [], total: 0, page: 1, pageSize: 1 });

    renderAdmin();

    for (const name of BUTTONS) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.getByText("Trạng thái hệ thống & SLA")).toBeInTheDocument();
    expect(await screen.findByText("Ổn định")).toBeInTheDocument();

    for (const label of API_CARD_LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
      const value = screen.getByRole("status", { name: `${label}: đang tải` });
      expect(value.querySelector("p")).toBeNull();
    }
    expect(screen.getByText("người dùng")).toBeInTheDocument();
    expect(screen.getByText("báo giá")).toBeInTheDocument();
    expect(screen.getByText("khách hàng")).toBeInTheDocument();
    expect(screen.queryByText("4")).not.toBeInTheDocument();
    expect(screen.queryByText("9")).not.toBeInTheDocument();
    expect(screen.queryByText("15")).not.toBeInTheDocument();

    users.resolve({ total: 4 });
    customers.resolve({ total: 9 });
    quotations.resolve({ total: 15 });

    expect(await screen.findByText("4")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Tài khoản đang hoạt động: đang tải" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: "Quản lý người dùng" })).queryByRole("status")).not.toBeInTheDocument();
  });

  it("reflects overdue tasks in the SLA card", async () => {
    listUsers.mockResolvedValue({ total: 1 });
    listCustomers.mockResolvedValue({ total: 1 });
    listQuotations.mockResolvedValue({ total: 1 });
    listTaskInbox.mockResolvedValue({ tasks: [], total: 7, page: 1, pageSize: 1 });
    renderAdmin();
    expect(await screen.findByText("7 quá hạn")).toBeInTheDocument();
    expect(screen.queryByText("Ổn định")).not.toBeInTheDocument();
    expect(listTaskInbox).toHaveBeenCalledWith({ slaAlertState: "overdue", page: 1, pageSize: 1 });
  });

  it("does not claim stable when the SLA call fails", async () => {
    listUsers.mockResolvedValue({ total: 1 });
    listCustomers.mockResolvedValue({ total: 1 });
    listQuotations.mockResolvedValue({ total: 1 });
    listTaskInbox.mockRejectedValue(new Error("boom"));
    renderAdmin();
    expect(await screen.findByText("Không tải được số task quá hạn")).toBeInTheDocument();
    expect(screen.queryByText("Ổn định")).not.toBeInTheDocument();
  });
});

describe("DashAdminPage khi một API lỗi hoặc treo", () => {
  const cases = [
    ["listUsers", listUsers, "Tài khoản đang hoạt động"],
    ["listQuotations", listQuotations, "Tổng số báo giá trên hệ thống"],
    ["listCustomers", listCustomers, "Tổng số khách hàng"],
  ] as const;

  function mockAll() {
    listUsers.mockResolvedValue({ total: 4 });
    listQuotations.mockResolvedValue({ total: 4 });
    listCustomers.mockResolvedValue({ total: 4 });
    listTaskInbox.mockResolvedValue({ tasks: [], total: 0, page: 1, pageSize: 1 });
  }

  it.each(cases)("%s lỗi: chỉ ô tương ứng hiện «—»", async (_name, api, label) => {
    mockAll();
    api.mockRejectedValue(new Error("500"));
    renderAdmin();

    await waitFor(() => expect(screen.getAllByText("4")).toHaveLength(2));
    const card = screen.getByText(label).closest("article")!;
    await waitFor(() => expect(within(card).getByText("—")).toBeInTheDocument());
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it.each(cases)("%s treo: chỉ ô tương ứng còn đang tải", async (_name, api, label) => {
    mockAll();
    api.mockReturnValue(new Promise(() => {}));
    renderAdmin();

    await waitFor(() => expect(screen.getAllByText("4")).toHaveLength(2));
    expect(screen.getByRole("status", { name: `${label}: đang tải` })).toBeInTheDocument();
  });
});
