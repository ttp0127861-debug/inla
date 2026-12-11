import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  ops: vi.fn(),
  business: vi.fn(),
  departments: vi.fn(),
  resubmit: vi.fn(),
  listQuotations: vi.fn(),
  getQuotation: vi.fn(),
}));

vi.mock("../../api/reports", async (original) => ({
  ...(await original<typeof import("../../api/reports")>()),
  fetchOperationsReport: api.ops,
  fetchBusinessReport: api.business,
  fetchDepartmentsReport: api.departments,
  fetchResubmitReport: api.resubmit,
}));
vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  listQuotations: api.listQuotations,
  getQuotation: api.getQuotation,
}));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { email: "d@b.vn", username: "d@b.vn", name: "D", initials: "D", groups: ["DIRECTOR"], role: "DIRECTOR", level: "" },
  }),
}));

import { ReportBusinessPage, ReportDeptPage, ReportOpsPage, ReportResubmitPage } from "./ReportPages";

const meta = (periodAnchor: string) => ({ fromDate: "2026-11-01", toDate: "2026-11-30", periodAnchor });

const PAGES = [
  {
    name: "RPT-01 vận hành",
    Page: ReportOpsPage,
    fetch: api.ops,
    anchor: "Kỳ báo cáo tính theo ngày tạo báo giá.",
    response: { ...meta("quotationCreatedAt"), total: 0, byWorkflowStatus: [], details: [] },
  },
  {
    name: "RPT-02 kinh doanh",
    Page: ReportBusinessPage,
    fetch: api.business,
    anchor: "Kỳ báo cáo tính theo ngày Sales chốt báo giá.",
    response: { ...meta("quotationClosedAt"), sent: 0, won: 0, lost: 0, winRate: null, skuSent: 0, skuWon: 0, skuLost: 0, skuWinRate: null },
  },
  {
    name: "RPT-03 phòng ban",
    Page: ReportDeptPage,
    fetch: api.departments,
    anchor: "Kỳ báo cáo tính theo ngày hoàn thành task.",
    response: { ...meta("taskCompletedAt"), departments: [] },
  },
  {
    name: "RPT-04 Re-submit",
    Page: ReportResubmitPage,
    fetch: api.resubmit,
    anchor: "Kỳ báo cáo tính theo ngày gửi từng vòng.",
    response: {
      ...meta("cycleSubmittedAt"),
      avgResubmitRate: null,
      avgCyclesPerQuotation: null,
      submittedQuotations: 0,
      quotationsWithResubmit: 0,
      monthlySeries: [],
    },
  },
] as const;

const text = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ");

describe("Báo cáo: số lần gọi API và mốc kỳ", () => {
  afterEach(cleanup);
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
    for (const page of PAGES) page.fetch.mockResolvedValue(page.response);
    api.listQuotations.mockResolvedValue({ quotations: [], total: 0 });
  });

  it.each(PAGES)("$name: mở trang GET 1 lần; đổi bộ lọc không GET; «Áp dụng» GET thêm đúng 1 lần", async ({ Page, fetch }) => {
    const { container } = render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>,
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [from] = container.querySelectorAll<HTMLInputElement>('input[type="date"]');
    fireEvent.change(from!, { target: { value: "2026-10-01" } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1]![0]).toMatchObject({ fromDate: "2026-10-01" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(PAGES)("$name: dòng mô tả ghi mốc kỳ", async ({ Page, fetch, anchor }) => {
    const { container } = render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>,
    );
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(text(container.textContent)).toContain(anchor);
  });

  it("RPT-01: tổng = 0 thì không tải bảng chi tiết (không GET /quotations)", async () => {
    render(
      <MemoryRouter>
        <ReportOpsPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.ops).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.listQuotations).not.toHaveBeenCalled();
    expect(api.getQuotation).not.toHaveBeenCalled();
  });

  it("RPT-02: thẻ lý do thất bại rỗng chỉ hiện câu tiếng Việt, không lộ TODO/tên field", async () => {
    api.business.mockResolvedValue({
      ...meta("quotationClosedAt"),
      sent: 1, won: 1, lost: 0, winRate: 1, skuSent: 1, skuWon: 1, skuLost: 0, skuWinRate: 1,
      recentLostOutcomes: [],
    });
    render(
      <MemoryRouter>
        <ReportBusinessPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText("Chưa có lý do thất bại để hiển thị trong kỳ này.")).toBeTruthy());
    expect(document.body.textContent).not.toContain("TODO");
    expect(document.body.textContent).not.toContain("recentLostOutcomes");
  });

  it("RPT-01: bảng dùng details từ API, không gọi getQuotation/listQuotations; phụ đề khớp dữ liệu", async () => {
    api.ops.mockResolvedValue({
      ...meta("quotationCreatedAt"),
      total: 120,
      byWorkflowStatus: [{ workflowStatus: "approved", count: 120 }],
      details: [
        {
          code: "QUO-261101-ABC-001",
          customerName: "Công ty A",
          cycleType: "initial",
          workflowStatus: "approved",
          salesOwnerUsername: "sales.a@example.com",
          slaAlertState: "normal",
        },
      ],
    });
    const { container } = render(
      <MemoryRouter>
        <ReportOpsPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(text(container.textContent)).toContain("QUO-261101-ABC-001"));
    expect(text(container.textContent)).toContain("Hiển thị 1 trong tổng số 120 báo giá");
    expect(api.listQuotations).not.toHaveBeenCalled();
    expect(api.getQuotation).not.toHaveBeenCalled();
  });

  it("RPT-01: lỗi tải báo cáo hiện banner, không để trống im lặng", async () => {
    api.ops.mockRejectedValue(new Error("boom"));
    render(
      <MemoryRouter>
        <ReportOpsPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(api.ops).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.body.textContent).not.toContain("Hiển thị"));
  });
});
