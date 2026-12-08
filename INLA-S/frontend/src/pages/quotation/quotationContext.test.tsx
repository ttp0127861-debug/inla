import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import { QuotationLayout } from "./QuotationLayout";
import { useQuotationContext } from "./quotationContext";

const auth = vi.hoisted(() => ({ user: null as AuthUser | null }));
const getQuotation = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/quotations", () => ({
  getQuotation: (...args: unknown[]) => getQuotation(...args),
  quotationsErrorMessage: (error: unknown) => String(error),
}));

function user(groups: string[]): AuthUser {
  return {
    email: "sales@example.com",
    username: "sales.user",
    name: "Sales",
    initials: "S",
    groups,
    role: groups[0] ?? "USER",
    level: "",
  };
}

function draftDetail(salesOwnerUsername: string) {
  return {
    quotation: {
      id: "q1",
      code: "QUO-261201-963-01",
      salesOwnerUsername,
      customerId: null,
      contactId: null,
      customerSnapshotId: null,
      contactSnapshotId: null,
      clonedFromSnapshotId: null,
      workflowStatus: "draft",
      businessOutcome: "not_updated",
      currentCycleId: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: null,
      cancelledAt: null,
      cancelledBy: null,
    },
    tasks: [],
    customerSnapshot: null,
  };
}

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01"]}>
      <Routes>
        <Route
          path="/quotations/:code"
          element={
            <QuotationLayout>
              <p>Nội dung báo giá</p>
            </QuotationLayout>
          }
        />
        <Route path="/shared/forbidden" element={<p>Cấm truy cập</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("QuotationLayout view guard", () => {
  afterEach(() => {
    cleanup();
    auth.user = null;
    getQuotation.mockReset();
  });

  it.each([
    ["QA", "other@example.com"],
    ["ADMIN", "sales@example.com"],
    ["ADMIN", "other@example.com"],
    ["SALES", "other@example.com"],
  ] as const)("rejects a draft for %s (%s) and does not keep the detail content", async (group, owner) => {
    auth.user = user([group]);
    getQuotation.mockResolvedValue(draftDetail(owner));
    renderDetail();
    expect(await screen.findByText("Cấm truy cập")).toBeInTheDocument();
    expect(screen.queryByText("Nội dung báo giá")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "QUO-261201-963-01" })).not.toBeInTheDocument();
  });

  it("lets the SALES owner open their own draft (read-only view, T19 14/17)", async () => {
    auth.user = user(["SALES"]);
    getQuotation.mockResolvedValue(draftDetail("sales@example.com"));
    renderDetail();
    expect(await screen.findByText("Nội dung báo giá")).toBeInTheDocument();
    expect(screen.queryByText("Cấm truy cập")).not.toBeInTheDocument();
  });

  it("loads a QUO quotation code instead of treating it as missing", async () => {
    auth.user = user(["SALES"]);
    const detail = draftDetail("sales@example.com");
    detail.quotation.code = "QUO-261201-963-01";
    detail.quotation.workflowStatus = "approved";
    getQuotation.mockResolvedValue(detail);
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01"]}>
        <Routes>
          <Route
            path="/quotations/:code"
            element={
              <QuotationLayout>
                <p>Nội dung báo giá</p>
              </QuotationLayout>
            }
          />
          <Route path="/shared/not-found" element={<p>Không tìm thấy</p>} />
          <Route path="/shared/forbidden" element={<p>Cấm truy cập</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "QUO-261201-963-01" })).toBeInTheDocument();
    expect(screen.getByText("Nội dung báo giá")).toBeInTheDocument();
    expect(getQuotation).toHaveBeenCalledWith("QUO-261201-963-01");
    expect(screen.queryByText("Không tìm thấy")).not.toBeInTheDocument();
  });
});

describe("QuotationLayout tải chi tiết", () => {
  afterEach(() => {
    cleanup();
    auth.user = null;
    getQuotation.mockReset();
  });

  it("chuyển tab trong cùng báo giá không GET /quotations/{code} lại (mỗi tab một route, như App)", async () => {
    auth.user = user(["DIRECTOR"]);
    const detail = draftDetail("sales@example.com");
    detail.quotation.workflowStatus = "approved";
    getQuotation.mockResolvedValue(detail);
    const tab = (label: string, to: string, body: string) => (
      <QuotationLayout>
        <Link to={to}>{label}</Link>
        <p>{body}</p>
      </QuotationLayout>
    );
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01"]}>
        <Routes>
          <Route path="/quotations/:code" element={tab("Sang File", "/quotations/QUO-261201-963-01/files", "Tab Sales")} />
          <Route path="/quotations/:code/files" element={tab("Về Sales", "/quotations/QUO-261201-963-01", "Tab File")} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Tab Sales")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Sang File"));
    expect(await screen.findByText("Tab File")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Về Sales"));
    expect(await screen.findByText("Tab Sales")).toBeInTheDocument();
    expect(getQuotation).toHaveBeenCalledTimes(1);
  });

  function ApplyButton() {
    const { applyDetail, detail } = useQuotationContext();
    return (
      <button type="button" onClick={() => detail && applyDetail({ ...detail })}>
        Áp dữ liệu mới
      </button>
    );
  }

  it("mở báo giá: đúng 1 GET; applyDetail (sau Lưu / Hoàn thành) không GET thêm", async () => {
    auth.user = user(["DIRECTOR"]);
    const detail = draftDetail("sales@example.com");
    detail.quotation.workflowStatus = "approved";
    getQuotation.mockResolvedValue(detail);
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01"]}>
        <Routes>
          <Route path="/quotations/:code" element={<QuotationLayout><ApplyButton /></QuotationLayout>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText("Áp dữ liệu mới"));
    fireEvent.click(screen.getByText("Áp dữ liệu mới"));
    expect(getQuotation).toHaveBeenCalledTimes(1);
    expect(getQuotation).toHaveBeenCalledWith("QUO-261201-963-01");
  });

  it("sang báo giá khác: GET đúng 1 lần cho mã mới", async () => {
    auth.user = user(["DIRECTOR"]);
    getQuotation.mockImplementation(async (code: string) => {
      const detail = draftDetail("sales@example.com");
      detail.quotation.code = code;
      detail.quotation.workflowStatus = "approved";
      return detail;
    });
    render(
      <MemoryRouter initialEntries={["/quotations/QUO-261201-963-01"]}>
        <Routes>
          <Route
            path="/quotations/:code"
            element={
              <QuotationLayout>
                <Link to="/quotations/QUO-261201-963-02">Báo giá khác</Link>
              </QuotationLayout>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByText("Báo giá khác"));
    expect(await screen.findByRole("heading", { name: "QUO-261201-963-02" })).toBeInTheDocument();
    await screen.findByText("Báo giá khác");
    expect(getQuotation.mock.calls).toEqual([["QUO-261201-963-01"], ["QUO-261201-963-02"]]);
  });
});
