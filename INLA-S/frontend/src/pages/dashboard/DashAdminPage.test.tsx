import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashAdminPage } from "./DashboardPages";

const listUsers = vi.hoisted(() => vi.fn());
const listCustomers = vi.hoisted(() => vi.fn());
const listQuotations = vi.hoisted(() => vi.fn());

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
  return { ...actual, listQuotations: (params: unknown) => listQuotations(params) };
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
});

describe("DashAdminPage loading", () => {
  it("shows buttons, labels, and the static SLA card while only API numbers shimmer", async () => {
    const users = deferred<{ total: number }>();
    const customers = deferred<{ total: number }>();
    const quotations = deferred<{ total: number }>();
    listUsers.mockReturnValue(users.promise);
    listCustomers.mockReturnValue(customers.promise);
    listQuotations.mockReturnValue(quotations.promise);

    renderAdmin();

    for (const name of BUTTONS) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.getByText("Ổn định")).toBeInTheDocument();
    expect(screen.getByText("Đang vận hành ổn định")).toBeInTheDocument();
    expect(screen.getByText("Trạng thái hệ thống & SLA")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Trạng thái hệ thống & SLA: đang tải" })).not.toBeInTheDocument();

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
});
