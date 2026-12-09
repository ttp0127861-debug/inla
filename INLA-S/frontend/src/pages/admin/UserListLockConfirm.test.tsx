import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UserListBody } from "./AdminPages";

const disableUser = vi.hoisted(() => vi.fn());
const enableUser = vi.hoisted(() => vi.fn());

const user = (over: Record<string, unknown>) => ({
  username: "a",
  email: "a@inla.vn",
  name: "An",
  phoneNumber: "",
  role: "SALES",
  level: 1,
  enabled: true,
  status: "CONFIRMED",
  ...over,
});

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { email: "admin@inla.vn" } }) }));
vi.mock("../../api/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/users")>();
  return {
    ...actual,
    listAllUsers: () => Promise.resolve({ users: [user({}), user({ username: "b", email: "b@inla.vn", name: "Bình", enabled: false })] }),
    listRoles: () => Promise.resolve({ roles: [] }),
    disableUser: (u: string) => disableUser(u),
    enableUser: (u: string) => enableUser(u),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function setup() {
  render(
    <MemoryRouter>
      <UserListBody />
    </MemoryRouter>,
  );
  await screen.findByText("An");
}

describe("UserListBody khóa/mở khóa", () => {
  it("bấm biểu tượng khóa chỉ mở modal, chưa gọi API", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Khóa" }));
    expect(screen.getByText(/Xác nhận khóa tài khoản An/)).toBeTruthy();
    expect(disableUser).not.toHaveBeenCalled();
  });

  it("Hủy và × đóng modal, không gọi API", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Khóa" }));
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByText(/Xác nhận khóa/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Khóa" }));
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByText(/Xác nhận khóa/)).toBeNull();
    expect(disableUser).not.toHaveBeenCalled();
  });

  it("xác nhận gọi đúng một lần và đóng modal", async () => {
    disableUser.mockResolvedValue({ user: user({ enabled: false }) });
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Khóa" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Khóa" }).at(-1)!);
    await waitFor(() => expect(screen.queryByText(/Xác nhận khóa/)).toBeNull());
    expect(disableUser).toHaveBeenCalledTimes(1);
    expect(disableUser).toHaveBeenCalledWith("a");
  });

  it("mở khóa cũng cần xác nhận", async () => {
    enableUser.mockResolvedValue({ user: user({ username: "b", enabled: true }) });
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Mở khóa" }));
    expect(enableUser).not.toHaveBeenCalled();
    expect(screen.getByText(/Xác nhận mở khóa tài khoản Bình/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Mở khóa" }).at(-1)!);
    await waitFor(() => expect(enableUser).toHaveBeenCalledTimes(1));
  });
});
