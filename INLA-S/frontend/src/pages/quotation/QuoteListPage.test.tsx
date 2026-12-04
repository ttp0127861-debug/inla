import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { QuoteListPage } from "./QuotePages";

const auth = { user: null as AuthUser | null };
const listCalls = vi.hoisted(() => vi.fn());
const listState = vi.hoisted(() => ({ quotations: [] as QuotationTableRow[] }));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: unknown) => {
      listCalls(params);
      return Promise.resolve({
        quotations: listState.quotations,
        page: 1,
        pageSize: 50,
        total: listState.quotations.length,
      });
    },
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

  it("shows Clone for ADMIN and hides Create", () => {
    renderList(["ADMIN"]);
    expect(screen.getByRole("link", { name: "Sao chép (Clone)" })).toHaveAttribute("href", "/quotations/clone");
    expect(screen.queryByRole("link", { name: "+ Tạo báo giá mới" })).not.toBeInTheDocument();
  });

  it("shows Create for SALES and hides Clone", () => {
    renderList(["SALES"]);
    expect(screen.getByRole("link", { name: "+ Tạo báo giá mới" })).toHaveAttribute("href", "/quotations/new");
    expect(screen.queryByRole("link", { name: "Sao chép (Clone)" })).not.toBeInTheDocument();
  });

  it("shows both buttons when the user has ADMIN and SALES", () => {
    renderList(["SALES", "ADMIN"]);
    expect(screen.getByRole("link", { name: "Sao chép (Clone)" })).toBeInTheDocument();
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

  it("shows delete only on the SALES owner's draft and clone only on a non-draft", async () => {
    await renderRows(["SALES"], [ownDraft, otherDraft, live]);
    expect(icons("QUO-261201-963-01").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-01").delete).toBeInTheDocument();
    expect(icons("QUO-261201-963-02").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-02").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).toHaveAttribute("href", "/quotations/clone?source=QUO-261201-963-03");
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });

  it("shows clone on a non-draft for ADMIN and no delete on a draft", async () => {
    await renderRows(["ADMIN"], [ownDraft, live]);
    expect(icons("QUO-261201-963-01").clone).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-01").delete).not.toBeInTheDocument();
    expect(icons("QUO-261201-963-03").clone).toHaveAttribute("href", "/quotations/clone?source=QUO-261201-963-03");
    expect(icons("QUO-261201-963-03").delete).not.toBeInTheDocument();
  });

  it("shows delete on an owned draft and clone on a non-draft when the user has both ADMIN and SALES", async () => {
    await renderRows(["ADMIN", "SALES"], [ownDraft, otherDraft, live]);
    expect(icons("QUO-261201-963-01").delete).toBeInTheDocument();
    expect(icons("QUO-261201-963-01").clone).not.toBeInTheDocument();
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
