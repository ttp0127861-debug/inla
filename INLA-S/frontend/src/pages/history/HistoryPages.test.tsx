import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotationsApiError, type TaskInboxResponse } from "../../api/quotations";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { TaskListPage } from "./HistoryPages";

const auth = { user: null as AuthUser | null };
const listQuotations = vi.hoisted(() => vi.fn());
const listTaskInbox = vi.hoisted(() => vi.fn());
const observers = vi.hoisted(() => [] as MockObserver[]);

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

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

function quotation(n: number, createdAt = "2026-12-01T00:00:00.000Z"): QuotationTableRow {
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
    createdAt,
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

type TaskSpec = { n: number; sla?: string; deadline?: string | null };

function taskPage(specs: TaskSpec[], pageNumber: number, total: number): TaskInboxResponse {
  return {
    tasks: specs.map(({ n, sla = "normal", deadline = null }) => ({
      quotation: quotation(n) as never,
      task: { id: `t-${n}`, taskType: "qa_rnd_review", slaDeadlineAt: deadline, slaAlertState: sla } as never,
    })),
    page: pageNumber,
    pageSize: 20,
    total,
  } as TaskInboxResponse;
}

function range(from: number, count: number): TaskSpec[] {
  return Array.from({ length: count }, (_, i) => ({ n: from + i }));
}

function renderPage(role: string) {
  auth.user = userWithRole(role);
  render(
    <MemoryRouter>
      <main>
        <TaskListPage />
      </main>
    </MemoryRouter>,
  );
}

function tableCodes(): string[] {
  return within(screen.getByRole("table"))
    .queryAllByRole("link")
    .map((link) => link.textContent ?? "");
}

async function scrollToBottom() {
  await waitFor(() => expect(observers.some((o) => !o.disconnected)).toBe(true));
  const observer = observers.filter((o) => !o.disconnected).at(-1)!;
  act(() => {
    observer.callback([{ isIntersecting: true } as IntersectionObserverEntry], observer as unknown as IntersectionObserver);
  });
}

function code(n: number): string {
  return quotation(n).code;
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

describe("Công việc — role không phải Sales (GET /quotations)", () => {
  it.each(["EXECUTOR", "QA", "R&D", "DIRECTOR", "ACCOUNTING", "ADMIN"])(
    "%s: opens with one request for page 1 of 20 and never walks every page",
    async (role) => {
      listQuotations.mockResolvedValue(quotationPage(1, 20, 644));

      renderPage(role);
      await waitFor(() => expect(tableCodes()).toHaveLength(20));

      expect(screen.getByRole("heading", { name: "Công việc" })).toBeInTheDocument();
      expect(listQuotations).toHaveBeenCalledTimes(1);
      expect(listQuotations).toHaveBeenCalledWith({ page: 1, pageSize: 20 }, { redirectOnForbidden: false });
      expect(listTaskInbox).not.toHaveBeenCalled();
    },
  );

  it("keeps API order exactly, without re-sorting by createdAt", async () => {
    listQuotations.mockResolvedValue({
      quotations: [
        quotation(1, "2020-01-01T00:00:00.000Z"),
        quotation(2, "2026-06-01T00:00:00.000Z"),
        quotation(3, "2023-03-01T00:00:00.000Z"),
      ],
      page: 1,
      pageSize: 20,
      total: 3,
    });

    renderPage("QA");
    await waitFor(() => expect(tableCodes()).toEqual([code(1), code(2), code(3)]));
  });

  it("loads page 2 only after scrolling to the bottom, appends it in API order, then stops", async () => {
    listQuotations.mockImplementation((params: { page: number }) =>
      Promise.resolve(quotationPage(params.page, params.page === 1 ? 20 : 3, 23)),
    );

    renderPage("EXECUTOR");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(listQuotations).toHaveBeenCalledTimes(1);

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(23));
    expect(tableCodes()).toEqual(Array.from({ length: 23 }, (_, i) => code(i + 1)));
    expect(listQuotations).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 }, { redirectOnForbidden: false });
    await waitFor(() => expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument());
    expect(listQuotations).toHaveBeenCalledTimes(2);
  });

  it("on 403 shows the Vietnamese hint and pages /tasks instead, 20 at a time", async () => {
    listQuotations.mockRejectedValue(new QuotationsApiError(403, "FORBIDDEN", "Forbidden"));
    listTaskInbox.mockImplementation((params: { page: number }) =>
      Promise.resolve(params.page === 1 ? taskPage(range(1, 20), 1, 22) : taskPage(range(21, 2), 2, 22)),
    );

    renderPage("QA");
    expect(screen.getByRole("heading", { name: "Công việc" })).toBeInTheDocument();
    expect(await screen.findByText(/Bạn chưa có quyền xem toàn bộ báo giá/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/task inbox/i);
    await waitFor(() => expect(tableCodes()).toHaveLength(20));

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(22));
    expect(listQuotations).toHaveBeenCalledTimes(1);
    expect(listTaskInbox.mock.calls.map(([p]) => p)).toEqual([
      { page: 1, pageSize: 20, slaAlertState: undefined },
      { page: 2, pageSize: 20, slaAlertState: undefined },
    ]);
  });

  it("shows the API error in the table when page 1 fails", async () => {
    listQuotations.mockRejectedValue(new QuotationsApiError(500, "INTERNAL", "Không tải được danh sách."));

    renderPage("DIRECTOR");
    expect(await screen.findByText("Không tải được danh sách.")).toBeInTheDocument();
    expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument();
    expect(listQuotations).toHaveBeenCalledTimes(1);
  });
});

describe("Danh sách ưu tiên SLA — Sales (GET /tasks)", () => {
  it("opens with one request for page 1 of 20 and keeps API order (no SLA re-sort)", async () => {
    // API trả «Trong hạn» trước «Quá hạn»: giao diện phải giữ nguyên.
    listTaskInbox.mockResolvedValue(
      taskPage(
        [
          { n: 1, sla: "normal", deadline: "2026-12-20T00:00:00.000Z" },
          { n: 2, sla: "overdue", deadline: "2026-12-01T00:00:00.000Z" },
          { n: 3, sla: "warning", deadline: "2026-12-09T00:00:00.000Z" },
        ],
        1,
        3,
      ),
    );

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toEqual([code(1), code(2), code(3)]));
    expect(screen.getByRole("heading", { name: "Danh sách ưu tiên SLA" })).toBeInTheDocument();
    expect(listTaskInbox).toHaveBeenCalledTimes(1);
    expect(listTaskInbox).toHaveBeenCalledWith({ page: 1, pageSize: 20, slaAlertState: undefined });
    expect(listQuotations).not.toHaveBeenCalled();
  });

  it("loads the next page of tasks only on scroll", async () => {
    listTaskInbox.mockImplementation((params: { page: number }) =>
      Promise.resolve(params.page === 1 ? taskPage(range(1, 20), 1, 30) : taskPage(range(21, 10), 2, 30)),
    );

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(listTaskInbox).toHaveBeenCalledTimes(1);

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(30));
    expect(listTaskInbox).toHaveBeenLastCalledWith({ page: 2, pageSize: 20, slaAlertState: undefined });
    expect(listTaskInbox).toHaveBeenCalledTimes(2);
  });

  it("changing the SLA filter restarts from page 1 with that filter and drops the old rows", async () => {
    listTaskInbox.mockImplementation((params: { page: number; slaAlertState?: string }) => {
      if (params.slaAlertState === "warning") return Promise.resolve(taskPage([{ n: 90, sla: "warning" }], 1, 1));
      return Promise.resolve(taskPage(range(1, 20), params.page, 40));
    });

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));

    act(() => screen.getByRole("button", { name: "Gần đến hạn" }).click());
    await waitFor(() => expect(tableCodes()).toEqual([code(90)]));
    expect(listTaskInbox).toHaveBeenLastCalledWith({ page: 1, pageSize: 20, slaAlertState: "warning" });
    expect(listTaskInbox).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument();
  });

  it("sends the filter on every next page too", async () => {
    listTaskInbox.mockImplementation((params: { page: number }) =>
      Promise.resolve(taskPage(range((params.page - 1) * 20 + 1, 20), params.page, 60)),
    );

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    act(() => screen.getByRole("button", { name: "Quá hạn" }).click());
    await waitFor(() => expect(listTaskInbox).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(tableCodes()).toHaveLength(20));

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(40));
    expect(listTaskInbox).toHaveBeenLastCalledWith({ page: 2, pageSize: 20, slaAlertState: "overdue" });
    expect(listTaskInbox).toHaveBeenCalledTimes(3);
  });
});
