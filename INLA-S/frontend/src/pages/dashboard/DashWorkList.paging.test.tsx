import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotationsApiError, type TaskInboxResponse } from "../../api/quotations";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { QUOTATION_LIST_FORBIDDEN_HINT } from "../../lib/taskInbox";
import { DashDirectorPage, DashExecutorPage, DashQaPage, DashRndPage } from "./DashboardPages";

const auth = { user: null as AuthUser | null };
const listQuotations = vi.hoisted(() => vi.fn());
const listTaskInbox = vi.hoisted(() => vi.fn());
const observers = vi.hoisted(() => [] as MockObserver[]);

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: unknown, options?: unknown) => listQuotations(params, options),
    listTaskInbox: (params: unknown) => listTaskInbox(params),
  };
});

class MockObserver {
  disconnected = false;
  constructor(readonly callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  takeRecords() {
    return [];
  }
}

function userWithRole(role: string): AuthUser {
  return {
    email: `${role.toLowerCase()}@example.com`,
    username: role.toLowerCase(),
    name: role,
    initials: role[0],
    groups: [role],
    role,
    level: "",
  };
}

function quotation(n: number): QuotationTableRow {
  return {
    code: `QUO-261201-${String(n).padStart(3, "0")}-01`,
    salesOwnerUsername: "sales@example.com",
    customerId: null,
    contactId: null,
    customerSnapshotId: null,
    contactSnapshotId: null,
    clonedFromSnapshotId: null,
    workflowStatus: "qa_rnd_review",
    businessOutcome: "not_updated",
    currentCycleId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    createdBy: null,
    cancelledAt: null,
    cancelledBy: null,
    customerName: "Khách",
  };
}

function quotationPage(pageNumber: number, count: number, total: number) {
  return {
    quotations: Array.from({ length: count }, (_, i) => quotation((pageNumber - 1) * 20 + i + 1)),
    page: pageNumber,
    pageSize: 20,
    total,
  };
}

function taskPage(pageNumber: number, count: number, total: number): TaskInboxResponse {
  return {
    tasks: Array.from({ length: count }, (_, i) => ({
      quotation: quotation(500 + (pageNumber - 1) * 20 + i) as never,
      task: {
        id: `t-${pageNumber}-${i}`,
        taskType: "qa_rnd_review",
        deadlineAt: null,
        slaAlertState: "normal",
      } as never,
    })),
    page: pageNumber,
    pageSize: 20,
    total,
  } as TaskInboxResponse;
}

/** `listTaskInbox` cho 2 ô đếm SLA (`pageSize=1`). */
function slaCount(params: { slaAlertState?: string }) {
  if (params.slaAlertState === "warning") return Promise.resolve(taskPage(1, 0, 3));
  if (params.slaAlertState === "overdue") return Promise.resolve(taskPage(1, 0, 2));
  return undefined;
}

function renderPage(Page: ComponentType, role = "EXECUTOR") {
  auth.user = userWithRole(role);
  render(
    <MemoryRouter>
      <main>
        <Page />
      </main>
    </MemoryRouter>,
  );
}

function tableCodes(): string[] {
  return within(screen.getByRole("table"))
    .queryAllByRole("link")
    .map((link) => link.textContent ?? "");
}

function tileValue(label: string): string {
  const tile = screen.getByText(label).closest("article");
  if (!tile) throw new Error(`tile ${label} not found`);
  return tile.textContent?.replace(label, "").trim() ?? "";
}

async function scrollToBottom() {
  await waitFor(() => expect(observers.some((o) => !o.disconnected)).toBe(true));
  const observer = observers.filter((o) => !o.disconnected).at(-1)!;
  act(() => {
    observer.callback([{ isIntersecting: true } as IntersectionObserverEntry], observer as unknown as IntersectionObserver);
  });
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", MockObserver);
});

afterEach(() => {
  cleanup();
  listQuotations.mockReset();
  listTaskInbox.mockReset();
  observers.length = 0;
  vi.unstubAllGlobals();
});

describe("Tổng quan công việc — số request khi mở màn", () => {
  it.each([
    ["EXECUTOR", DashExecutorPage],
    ["QA", DashQaPage],
    ["R&D", DashRndPage],
    ["DIRECTOR", DashDirectorPage],
  ] as const)("%s: one list page of 20 plus two SLA counts, never the whole quotation list", async (role, Page) => {
    listQuotations.mockResolvedValue(quotationPage(1, 20, 644));
    listTaskInbox.mockImplementation((params) => slaCount(params));

    renderPage(Page, role);
    await waitFor(() => expect(tableCodes()).toHaveLength(20));

    expect(listQuotations).toHaveBeenCalledTimes(1);
    expect(listQuotations).toHaveBeenCalledWith({ page: 1, pageSize: 20 }, { redirectOnForbidden: false });
    expect(listTaskInbox).toHaveBeenCalledTimes(2);
    for (const [params] of listTaskInbox.mock.calls) {
      expect(params).toMatchObject({ page: 1, pageSize: 1 });
    }
  });
});

describe("Tổng quan công việc — ô KPI", () => {
  it("takes «Báo giá (trừ nháp)» from page 1 total and the SLA tiles from the count calls", async () => {
    listQuotations.mockResolvedValue(quotationPage(1, 20, 644));
    listTaskInbox.mockImplementation((params) => slaCount(params));

    renderPage(DashExecutorPage);
    await waitFor(() => expect(tileValue("Báo giá (trừ nháp)")).toBe("644"));
    expect(tileValue("Gần đến hạn (task)")).toBe("3");
    expect(tileValue("Quá hạn (task)")).toBe("2");
  });

  it("shows the count error but keeps the list when the SLA counts fail", async () => {
    listQuotations.mockResolvedValue(quotationPage(1, 5, 5));
    listTaskInbox.mockRejectedValue(new QuotationsApiError(500, "INTERNAL", "Máy chủ lỗi."));

    renderPage(DashExecutorPage);
    await waitFor(() => expect(tableCodes()).toHaveLength(5));
    expect(await screen.findByText("Máy chủ lỗi.")).toBeInTheDocument();
  });
});

describe("Tổng quan công việc — cuộn vô hạn", () => {
  it("shows all 20 rows of page 1 (no 10-row cap) and loads page 2 only after scrolling to the bottom", async () => {
    listQuotations.mockImplementation((params: { page: number }) =>
      Promise.resolve(quotationPage(params.page, params.page === 1 ? 20 : 15, 35)),
    );
    listTaskInbox.mockImplementation((params) => slaCount(params));

    renderPage(DashExecutorPage);
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(listQuotations).toHaveBeenCalledTimes(1);

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(35));
    expect(listQuotations).toHaveBeenCalledTimes(2);
    expect(listQuotations).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }, { redirectOnForbidden: false });
    expect(tableCodes()).toEqual(Array.from({ length: 35 }, (_, i) => quotation(i + 1).code));
    await waitFor(() => expect(screen.queryByTestId("dashboard-work-list-more")).not.toBeInTheDocument());
    expect(listTaskInbox).toHaveBeenCalledTimes(2);
  });

  it("falls back to paging /tasks when /quotations is forbidden, and keeps paging there", async () => {
    listQuotations.mockRejectedValue(new QuotationsApiError(403, "FORBIDDEN", "Forbidden"));
    listTaskInbox.mockImplementation((params: { slaAlertState?: string; page: number }) => {
      const count = slaCount(params);
      if (count) return count;
      return Promise.resolve(taskPage(params.page, params.page === 1 ? 20 : 4, 24));
    });

    renderPage(DashExecutorPage);
    expect(await screen.findByText(QUOTATION_LIST_FORBIDDEN_HINT)).toBeInTheDocument();
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(tileValue("Báo giá (trừ nháp)")).toBe("24");

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(24));
    expect(listQuotations).toHaveBeenCalledTimes(1);
    const listCalls = listTaskInbox.mock.calls.map(([p]) => p).filter((p) => !p.slaAlertState);
    expect(listCalls).toEqual([
      { page: 1, pageSize: 20 },
      { page: 2, pageSize: 20 },
    ]);
  });

  it("shows the list error in the table when page 1 fails for another reason", async () => {
    listQuotations.mockRejectedValue(new QuotationsApiError(500, "INTERNAL", "Không tải được danh sách."));
    listTaskInbox.mockImplementation((params) => slaCount(params));

    renderPage(DashExecutorPage);
    expect(await screen.findByText("Không tải được danh sách.")).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-work-list-more")).not.toBeInTheDocument();
    expect(listQuotations).toHaveBeenCalledTimes(1);
  });
});
