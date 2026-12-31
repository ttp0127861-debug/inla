import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerShellRoute } from "./CustomerPages";

const auth = vi.hoisted(() => ({ groups: [] as string[] }));

vi.mock("../../api/customers", async (orig) => ({
  ...(await orig<object>()),
  getCustomer: () =>
    Promise.resolve({ customer: { code: "KH-1", name: "Cty A", customerType: "individual", status: 1 } }),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { groups: auth.groups } }) }));

async function renderCustomer(groups: string[]) {
  auth.groups = groups;
  render(
    <MemoryRouter initialEntries={["/customers/KH-1"]}>
      <Routes>
        <Route path="/customers/:code" element={<CustomerShellRoute />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Cty A" });
}

describe("Nút «Tạo báo giá» theo quyền", () => {
  afterEach(cleanup);

  it("chỉ ADMIN: không thấy nút", async () => {
    await renderCustomer(["ADMIN"]);
    expect(screen.queryByText("Tạo báo giá")).toBeNull();
  });

  it.each([[["SALES"]], [["ADMIN", "SALES"]]])("%j: thấy nút", async (groups) => {
    await renderCustomer(groups);
    expect(screen.getByRole("link", { name: "Tạo báo giá" })).toBeTruthy();
  });
});
