import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ getDetail: vi.fn() }));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  getQuotation: state.getDetail,
}));
vi.mock("./QuotePages", () => ({ QuoteListPage: () => null, QuoteRequestPage: () => null }));
vi.mock("./QuotationLayout", () => ({ QuotationLayout: () => null }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ status: "authenticated", user: null }) }));

import { QuoteClonePage } from "./QuoteFlows";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("QuoteClonePage", () => {
  it("báo lỗi và khóa nút Sao chép khi tải báo giá nguồn thất bại", async () => {
    state.getDetail.mockRejectedValue(new Error("network"));
    render(
      <MemoryRouter initialEntries={["/quotations/clone?source=QUO-261201-963-001"]}>
        <QuoteClonePage />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/copyAttachmentIds/)).toBeNull();
    await waitFor(() => expect(screen.getByText(/không|lỗi|thử lại/i, { selector: "p.text-\\[\\#b91c1c\\]" })).toBeTruthy());
    expect((screen.getByRole("button", { name: "Sao chép" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
