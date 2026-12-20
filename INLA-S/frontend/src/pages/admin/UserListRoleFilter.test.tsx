import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UserListBody } from "./AdminPages";

const base = { phoneNumber: "", level: 1, enabled: true, status: "CONFIRMED" };

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { email: "admin@inla.vn" } }) }));
vi.mock("../../api/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/users")>();
  return {
    ...actual,
    listAllUsers: () =>
      Promise.resolve({
        users: [
          { ...base, username: "an", email: "an@inla.vn", name: "An", role: "ADMIN", roles: ["ADMIN", "SALES"] },
          { ...base, username: "bi", email: "bi@inla.vn", name: "Bình", role: "ADMIN", roles: ["ADMIN"] },
        ],
      }),
    listRoles: () => Promise.resolve({ roles: [{ name: "SALES", description: "", precedence: 1 }] }),
  };
});

afterEach(cleanup);

describe("UserListBody lọc vai trò", () => {
  it("lọc theo SALES vẫn thấy tài khoản ADMIN+SALES", async () => {
    render(<MemoryRouter><UserListBody /></MemoryRouter>);
    await screen.findByText("An");
    await screen.findByRole("option", { name: /sales/i });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "SALES" } });
    fireEvent.click(screen.getByRole("button", { name: "Lọc" }));
    expect(screen.getByText("An")).toBeTruthy();
    expect(screen.queryByText("Bình")).toBeNull();
  });
});
