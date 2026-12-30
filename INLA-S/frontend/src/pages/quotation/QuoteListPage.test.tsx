import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { QuoteListPage } from "./QuotePages";

const auth = { user: null as AuthUser | null };
const listCalls = vi.hoisted(() => vi.fn());
const listState = vi.hoisted(() => ({ quotations: [] as QuotationTableRow[], total: null as number | null }));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: { page?: number }) => {
      listCalls(params);
      const page = params.page ?? 1;
      return Promise.resolve({
        // Trang 2 trở đi trả mã riêng để thấy dòng được nối thêm.
        quotations: page === 1 ? listState.quotations : [{ ...listState.quotations[0]!, code: `QUO-PAGE-${page}` }],
        page,
        pageSize: 50,
        total: listState.total ?? listState.quotations.length,
      });
    },
    deleteQuotation: () => Promise.resolve(),
  };
});

function userWith(groups: string[]): AuthUser {
  return {
    email: "user@example.com",
    username: "user",
    name: "User",
    initials: "U",
    groups,
    role: groups[0] ?? "USER",
    level: "",
  };
}

function listRow(code: string, workflowStatus: QuotationTableRow["workflowStatus"], salesOwnerUsername: string): QuotationTableRow {
  return {
    code,
    salesOwnerUsername,
    customerId: null,
    contactId: null,
    customerSnapshotId: null,
    contactSnapshotId: null,
    clonedFromSnapshotId: null,
    workflowStatus,
    businessOutcome: "not_updated",
    currentCycleId: null,
    createdAt: "2026-01-15T00:00:00.000Z",
    createdBy: null,
    cancelledAt: null,
    cancelledBy: null,
    customerName: "Khách",
  };
}

function renderList(groups: string[]) {
  auth.user = userWith(groups);
  render(
    <MemoryRouter>
      <QuoteListPage />
    </MemoryRouter>,
  );
}

async function renderRows(groups: string[], rows: QuotationTableRow[]) {
  listState.quotations = rows;
  auth.user = userWith(groups);
  render(
    <MemoryRouter>
      <QuoteListPage />
    </MemoryRouter>,
  );
  await screen.findByRole("link", { name: rows[0]?.code ?? "" });
}

describe("QuoteListPage làm mới sau Lưu nháp", () => {
  afterEach(() => {
    cleanup();
    auth.user = null;
    listState.quotations = [];
    listCalls.mockReset();
  });

  it("gọi lại listQuotations khi có inla:draft-saved, không gọi sau unmount", async () => {
    await renderRows(["SALES"], [listRow("QUO-1", "draft", "user@example.com")]);
    expect(listCalls).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new CustomEvent("inla:draft-saved", { detail: { code: "QUO-1" } }));
    });
    await waitFor(() => expect(listCalls).toHaveBeenCalledTimes(2));
    expect(listCalls).toHaveBeenLastCalledWith(expect.objectContaining({ pageSize: 50 }));
    cleanup();
    window.dispatchEvent(new CustomEvent("inla:draft-saved", { detail: { code: "QUO-1" } }));
    expect(listCalls).toHaveBeenCalledTimes(2);
  });
});

describe("QuoteListPage header actions", () => {
  afterEach(() => {
    cleanup();
    auth.user = null;
    listState.quotations = [];
  });

  it("hides the header Clone link and Create for ADMIN", () => {
    renderList(["ADMIN"]);
    expect(screen.queryByRole("link", { name: "Sao chép (Clone)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Tạo báo giá mới" })).not.toBeInTheDocument();
  });

  it("shows Create for SALES and no header Clone link", () => {
    renderList(["SALES"]);
    expect(screen.getByRole("link", { name: "+ Tạo báo giá mới" })).toHaveAttribute("href", "/quotations/new");
    expect(screen.queryByRole("link", { name: "Sao chép (Clone)" })).not.toBeInTheDocument();
  });

  it("shows only Create (no header Clone link) when the user has ADMIN and SALES", () => {
    renderList(["SALES", "ADMIN"]);
    expect(screen.queryByRole("link", { name: "Sao chép (Clone)" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Tạo báo giá mới" })).toBeInTheDocument();
  });

  it("omits cycle type and action columns and puts the delete column last", () => {
    renderList(["ADMIN"]);
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual([
      "Mã Báo giá",
      "Khách hàng",
      "Trạng thái quy trình",
      "Kết quả",
      "Sales phụ trách",
      "Ngày tạo",
      "",
    ]);
    expect(screen.queryByRole("link", { name: "Xem" })).not.toBeInTheDocument();
  });

  it("hides both buttons when the user has neither ADMIN nor SALES", () => {
    renderList(["QA"]);
    expect(screen.queryByRole("link", { name: "Sao chép (Clone)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Tạo báo giá mới" })).not.toBeInTheDocument();
  });
});

describe("QuoteListPage row icons", () => {
  const ownDraft = listRow("QUO-261201-963-01", "draft", "user@example.com");
  const otherDraft = listRow("QUO-261201-963-02", "draft", "other@example.com");
  const live = listRow("QUO-261201-963-03", "approved", "other@example.com");

  afterEach(() => {
    cleanup();
    auth.user = null;
    listState.quotations = [];
  });

  function icons(code: string) {
    const row = screen.getByRole("row", { name: new RegExp(code) });
    return {
      clone: within(row).queryByRole("link", { name: "Sao chép" }),
      delete: within(row).queryByRole("button", { name: "Xóa nháp" }),
    };
  }

  it("shows clone and delete only on the SALES owner's draft, nothing on a non-draft", async () => {
    await renderRows(["SALES"], [ownDraft, otherDraft, live]);
    expect(icons("QUO-261201-963-01").clone).toHaveAttribute("href", "/quotations/clone?source=QUO-261201-963-01");
    expect(icons("QUO-261201-963-01").delete).toBeInTheDocument();
    expect(icons("QUO-261201-963-02").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-02").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });

  it("shows clone on a non-draft for ADMIN and nothing on a draft", async () => {
    await renderRows(["ADMIN"], [ownDraft, live]);
    expect(icons("QUO-261201-963-01").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-01").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).toHaveAttribute("href", "/quotations/clone?source=QUO-261201-963-03");
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });

  it("applies each rule per row when the user has both ADMIN and SALES", async () => {
    await renderRows(["ADMIN", "SALES"], [ownDraft, otherDraft, live]);
    expect(icons("QUO-261201-963-01").delete).toBeInTheDocument();
    expect(icons("QUO-261201-963-01").clone).toBeInTheDocument();
    expect(icons("QUO-261201-963-02").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-02").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).toBeInTheDocument();
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });

  it("shows neither row icon for QA", async () => {
    await renderRows(["QA"], [ownDraft, live]);
    expect(icons("QUO-261201-963-01").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-01").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });
});

describe("QuoteListPage phân trang", () => {
  let reachBottom: () => void = () => {};
  let observing = false;
  /** Observer gắn trong effect, có thể sau khi dòng đã hiện: chờ gắn xong rồi mới giả lập cuộn. */
  const scrollToBottom = async () => {
    await waitFor(() => expect(observing).toBe(true));
    reachBottom();
  };

  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          reachBottom = () => act(() => callback([{ isIntersecting: true }]));
        }
        observe() {
          observing = true;
        }
        disconnect() {}
      },
    );
    listState.total = 120;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    auth.user = null;
    listState.quotations = [];
    listState.total = null;
    listCalls.mockReset();
    reachBottom = () => {};
    observing = false;
  });

  const first = listRow("QUO-261201-963-01", "draft", "user@example.com");

  it("cuộn tới đáy thì tải trang 2; đổi bộ lọc thì về trang 1", async () => {
    const user = userEvent.setup();
    await renderRows(["SALES"], [first]);
    expect(listCalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 50 }));
    expect(screen.getByTestId("quote-list-more")).toBeInTheDocument();

    await scrollToBottom();
    await screen.findByRole("link", { name: "QUO-PAGE-2" });
    expect(listCalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 50 }));

    await user.selectOptions(screen.getByDisplayValue("Trạng thái quy trình"), "approved");
    await user.click(screen.getByRole("button", { name: "Lọc" }));
    await waitFor(() =>
      expect(listCalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, workflowStatus: "approved" })),
    );
    await waitFor(() => expect(screen.queryByRole("link", { name: "QUO-PAGE-2" })).not.toBeInTheDocument());
  });

  it("xóa nháp thì tải lại từ trang 1", async () => {
    const user = userEvent.setup();
    await renderRows(["SALES"], [first]);
    await scrollToBottom();
    await screen.findByRole("link", { name: "QUO-PAGE-2" });
    listCalls.mockClear();

    const row = screen.getByRole("row", { name: new RegExp(first.code) });
    await user.click(within(row).getByRole("button", { name: "Xóa nháp" }));
    await user.click(screen.getByRole("button", { name: "Xóa" }));

    await waitFor(() => expect(listCalls).toHaveBeenCalledWith(expect.objectContaining({ page: 1 })));
  });
});
