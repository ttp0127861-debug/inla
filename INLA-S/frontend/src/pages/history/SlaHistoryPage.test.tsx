import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const getQuotation = vi.hoisted(() => vi.fn(() => new Promise(() => {})));

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ status: "authenticated", user: null }) }));
vi.mock("../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/quotations")>()),
  getQuotation,
}));

import { SlaHistoryPage } from "./HistoryPages";

describe("Lịch sử SLA (`/quotations/:code/sla`)", () => {
  afterEach(cleanup);

  it("trang không tự bọc khung chi tiết báo giá (route đã bọc): không vẽ lại đầu trang / tab, không GET báo giá lần hai", () => {
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261208-963-076/sla"]}>
        <Routes>
          <Route path="/quotations/:code/sla" element={<SlaHistoryPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Lịch sử SLA theo Task" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Yêu cầu Sales" })).toBeNull();
    expect(getQuotation).not.toHaveBeenCalled();
  });
});
