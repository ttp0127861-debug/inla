import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuotationDetailResponse } from "../../api/quotations";

const getQuotation = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
const detailRef = vi.hoisted(() => ({ value: null as unknown }));

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ status: "authenticated", user: null }) }));
vi.mock("../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/quotations")>()),
  getQuotation,
}));
vi.mock("../quotation/quotationContext", () => ({
  useQuotationDetailWhenReady: () => detailRef.value,
}));

import { SlaHistoryPage } from "./HistoryPages";

function detail(tasks: unknown[]): QuotationDetailResponse {
  return { currentCycle: { id: "c1", cycleNumber: 2 }, tasks } as unknown as QuotationDetailResponse;
}

describe("Lịch sử SLA (`/quotations/:code/sla`)", () => {
  afterEach(() => {
    cleanup();
    detailRef.value = null;
  });

  it("hiện task của báo giá, không còn dữ liệu giả, không GET báo giá lần hai", () => {
    detailRef.value = detail([
      { id: "t1", cycleId: "c1", taskType: "qa_rnd_review", slaStartedAt: "2026-01-27T02:10:00Z", slaDeadlineAt: "2026-01-27T04:10:00Z", slaCompletedAt: null, slaDurationHours: 1.5, slaAlertState: "overdue" },
      { id: "t2", cycleId: "c1", taskType: "executor_consolidation", slaDeadlineAt: null, slaAlertState: "normal" },
    ]);
    render(<SlaHistoryPage />);
    expect(screen.getByRole("heading", { name: "Lịch sử SLA theo Task" })).toBeInTheDocument();
    expect(screen.getByText("QA / R&D đánh giá")).toBeInTheDocument();
    expect(screen.getByText("Tổng hợp báo giá")).toBeInTheDocument();
    expect(screen.getAllByText("Vòng 2")).toHaveLength(2);
    expect(screen.getByText("1,5 giờ")).toBeInTheDocument();
    expect(screen.getByText("Quá hạn")).toBeInTheDocument();
    expect(screen.queryByText(/Lê Hoàng Nam|Trần Thị B|Phạm Văn D|mock/)).toBeNull();
    expect(screen.queryByText("Người xử lý")).toBeNull();
    expect(screen.queryByRole("link", { name: "Yêu cầu Sales" })).toBeNull();
    expect(getQuotation).not.toHaveBeenCalled();
  });

  it("báo giá 2 vòng: hiện task của cả hai vòng với đúng số vòng", () => {
    const current = { id: "t2", cycleId: "c1", taskType: "executor_consolidation", slaAlertState: "normal" };
    detailRef.value = {
      ...detail([current]),
      taskHistory: [
        { id: "t1", cycleId: "c0", cycleNumber: 1, taskType: "qa_rnd_review", slaAlertState: "normal" },
        { ...current, cycleNumber: 2 },
      ],
    };
    render(<SlaHistoryPage />);
    expect(screen.getByText("Vòng 1")).toBeInTheDocument();
    expect(screen.getByText("Vòng 2")).toBeInTheDocument();
    expect(screen.getByText("QA / R&D đánh giá")).toBeInTheDocument();
  });

  it("danh sách task rỗng hiện «Chưa có task»", () => {
    detailRef.value = detail([]);
    render(<SlaHistoryPage />);
    expect(screen.getByText("Chưa có task")).toBeInTheDocument();
  });

  it("đang tải: không hiện dòng rỗng", () => {
    detailRef.value = null;
    render(<SlaHistoryPage />);
    expect(screen.queryByText("Chưa có task")).toBeNull();
    expect(screen.getByRole("heading", { name: "Lịch sử SLA theo Task" })).toBeInTheDocument();
  });
});
