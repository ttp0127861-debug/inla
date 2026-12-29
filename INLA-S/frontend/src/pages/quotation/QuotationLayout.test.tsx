import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const getQuotation = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ status: "authenticated", user: { username: "sales@example.com", email: "sales@example.com", groups: ["SALES"] } }),
}));
vi.mock("../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/quotations")>()),
  getQuotation,
}));

import { mapQuotationDetailResponse } from "../../lib/quotationMappers";
import { formatDeadline } from "../../lib/taskInbox";
import { QuotationLayout } from "./QuotationLayout";

const code = "QUO-261225-999-001";
const deadline = "2026-12-26T03:00:00.000Z";

function renderLayout(workflowStatus: string, tasks: unknown[]) {
  getQuotation.mockResolvedValue(
    mapQuotationDetailResponse({
      quotation: { code, workflowStatus, salesOwnerUsername: "sales@example.com", businessOutcome: "not_updated", createdAt: "2026-12-25T03:00:00.000Z" },
      lineItems: [],
      tasks,
    }),
  );
  render(
    <MemoryRouter>
      <QuotationLayout code={code}>nội dung</QuotationLayout>
    </MemoryRouter>,
  );
}

const overdue = { id: "t1", taskType: "qa_rnd_review", taskStatus: "in_progress", slaDeadlineAt: deadline, slaAlertState: "overdue" };

describe("Đầu trang chi tiết báo giá — SLA", () => {
  afterEach(cleanup);

  it("task quá hạn: hiện hạn xử lý và «Quá hạn»", async () => {
    renderLayout("qa_rnd_review", [overdue]);
    expect(await screen.findByText(`Hạn: ${formatDeadline(deadline)} · Quá hạn`)).toBeInTheDocument();
    expect(screen.queryByText(/Trong hạn/)).toBeNull();
  });

  it.each([
    ["draft", [{ id: "t0", taskType: "sales_draft", taskStatus: "in_progress", slaAlertState: "normal" }]],
    ["closed", []],
    ["cancelled", [{ ...overdue, slaAlertState: "normal" }]],
  ])("%s: chỉ hiện ngày tạo, không có chỉ báo SLA", async (status, tasks) => {
    renderLayout(status, tasks);
    expect(await screen.findByText(/^Tạo ngày/)).toBeInTheDocument();
    expect(screen.queryByText(/Trong hạn|Hạn:/)).toBeNull();
  });
});
