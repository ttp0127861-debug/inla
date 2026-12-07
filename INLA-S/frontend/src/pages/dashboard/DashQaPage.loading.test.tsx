import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import { DashQaPage } from "./DashboardPages";

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    user: {
      email: "qa@example.com",
      username: "qa",
      name: "QA",
      initials: "Q",
      groups: ["QA"],
      role: "QA",
      level: "",
    } satisfies AuthUser,
  }),
}));

// API chưa trả: trang đang tải.
vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  const pending = () => new Promise<never>(() => {});
  return { ...actual, listQuotations: pending, listTaskInbox: pending };
});

describe("QA dashboard while loading", () => {
  it("shows card labels and table headers at once, shimmering only the numbers and rows", () => {
    render(
      <MemoryRouter>
        <DashQaPage />
      </MemoryRouter>,
    );

    for (const label of ["Báo giá (trừ nháp)", "Gần đến hạn (task)", "Quá hạn (task)"]) {
      const tile = screen.getByText(label).closest("article");
      expect(tile).toHaveAttribute("aria-busy", "true");
    }
    for (const header of ["Mã BG", "Khách hàng", "Công đoạn xử lý", "Hạn xử lý", "Cảnh báo SLA"]) {
      expect(screen.getByRole("columnheader", { name: header })).toBeInTheDocument();
    }
  });
});
