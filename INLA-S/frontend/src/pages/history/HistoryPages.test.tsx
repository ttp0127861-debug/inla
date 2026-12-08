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

type TaskSpec = { n: number; sla?: string; deadline?: string | null; type?: string; status?: string };

function taskPage(specs: TaskSpec[], pageNumber: number, total: number): TaskInboxResponse {
  return {
    tasks: specs.map(({ n, sla = "normal", deadline = null, type = "qa_rnd_review", status }) => ({
      quotation: { ...quotation(n), workflowStatus: status ?? quotation(n).workflowStatus } as never,
      task: { id: `t-${n}`, taskType: type, slaDeadlineAt: deadline, slaAlertState: sla } as never,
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

describe("Công việc — QA, R&D, EXECUTOR (GET /tasks)", () => {
  it.each(["QA", "R&D", "EXECUTOR"])(
    "%s: opens with one GET /tasks for page 1 of 20 and never calls GET /quotations",
    async (role) => {
      listTaskInbox.mockResolvedValue(taskPage(range(1, 20), 1, 644));

      renderPage(role);
      await waitFor(() => expect(tableCodes()).toHaveLength(20));

      expect(screen.getByRole("heading", { name: "Công việc" })).toBeInTheDocument();
      expect(listTaskInbox).toHaveBeenCalledTimes(1);
      expect(listTaskInbox).toHaveBeenCalledWith({ page: 1, pageSize: 20, slaAlertState: undefined });
      expect(listQuotations).not.toHaveBeenCalled();
    },
  );

  it("keeps API order exactly (no SLA or createdAt re-sort)", async () => {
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

    renderPage("QA");
    await waitFor(() => expect(tableCodes()).toEqual([code(1), code(2), code(3)]));
  });

  it("loads page 2 only after scrolling to the bottom, appends it in API order, then stops", async () => {
    listTaskInbox.mockImplementation((params: { page: number }) =>
      Promise.resolve(params.page === 1 ? taskPage(range(1, 20), 1, 23) : taskPage(range(21, 3), 2, 23)),
    );

    renderPage("EXECUTOR");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(listTaskInbox).toHaveBeenCalledTimes(1);

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(23));
    expect(tableCodes()).toEqual(Array.from({ length: 23 }, (_, i) => code(i + 1)));
    expect(listTaskInbox).toHaveBeenLastCalledWith({ page: 2, pageSize: 20, slaAlertState: undefined });
    await waitFor(() => expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument());
    expect(listTaskInbox).toHaveBeenCalledTimes(2);
    expect(listQuotations).not.toHaveBeenCalled();
  });

  it("does not show the SLA filter buttons (Sales only)", async () => {
    listTaskInbox.mockResolvedValue(taskPage(range(1, 1), 1, 1));

    renderPage("R&D");
    await waitFor(() => expect(tableCodes()).toHaveLength(1));
    expect(screen.queryByRole("button", { name: "Quá hạn" })).not.toBeInTheDocument();
  });

  it("shows the empty hint when there is no open task", async () => {
    listTaskInbox.mockResolvedValue(taskPage([], 1, 0));

    renderPage("QA");
    expect(await screen.findByText("Không có công việc đang mở phù hợp vai trò của bạn.")).toBeInTheDocument();
    expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument();
  });

  it("shows the API error in the table when page 1 fails", async () => {
    listTaskInbox.mockRejectedValue(new QuotationsApiError(500, "INTERNAL", "Không tải được danh sách."));

    renderPage("EXECUTOR");
    expect(await screen.findByText("Không tải được danh sách.")).toBeInTheDocument();
    expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument();
    expect(listTaskInbox).toHaveBeenCalledTimes(1);
    expect(listQuotations).not.toHaveBeenCalled();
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

describe("Danh sách ưu tiên SLA — dòng «Soạn nháp» (sales_draft)", () => {
  function rowOf(codeText: string): HTMLElement {
    const link = within(screen.getByRole("table")).getByRole("link", { name: codeText });
    return link.closest("tr") as HTMLElement;
  }

  it("shows «Soạn nháp», links to the edit page, and shows «—» for deadline and SLA", async () => {
    listTaskInbox.mockResolvedValue(
      taskPage(
        [
          { n: 1, type: "sales_closing", status: "approved", sla: "warning", deadline: "2026-12-09T00:00:00.000Z" },
          { n: 2, type: "sales_draft", status: "draft" },
        ],
        1,
        2,
      ),
    );

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toEqual([code(1), code(2)]));

    const draft = rowOf(code(2));
    expect(within(draft).getByRole("link", { name: code(2) })).toHaveAttribute("href", `/quotations/${code(2)}/edit`);
    expect(within(draft).getByText("Soạn nháp")).toBeInTheDocument();
    const cells = within(draft).getAllByRole("cell");
    expect(cells[3]).toHaveTextContent("—");
    expect(cells[4]).toHaveTextContent("—");
    expect(within(draft).queryByText("Trong hạn")).not.toBeInTheDocument();

    const closing = rowOf(code(1));
    expect(within(closing).getByRole("link", { name: code(1) })).toHaveAttribute("href", `/quotations/${code(1)}/closing`);
    expect(within(closing).getByText("Chốt kết quả")).toBeInTheDocument();
  });

  it("appends draft rows from page 2 after the closing rows of page 1, in API order", async () => {
    listTaskInbox.mockImplementation((params: { page: number }) =>
      Promise.resolve(
        params.page === 1
          ? taskPage(
              Array.from({ length: 20 }, (_, i) => ({ n: i + 1, type: "sales_closing", status: "approved" })),
              1,
              23,
            )
          : taskPage(
              [21, 22, 23].map((n) => ({ n, type: "sales_draft", status: "draft" })),
              2,
              23,
            ),
      ),
    );

    renderPage("SALES");
    await waitFor(() => expect(tableCodes()).toHaveLength(20));
    expect(screen.queryByText("Soạn nháp")).not.toBeInTheDocument();

    await scrollToBottom();
    await waitFor(() => expect(tableCodes()).toHaveLength(23));
    expect(tableCodes()).toEqual(Array.from({ length: 23 }, (_, i) => code(i + 1)));
    expect(screen.getAllByText("Soạn nháp")).toHaveLength(3);
    expect(listTaskInbox).toHaveBeenLastCalledWith({ page: 2, pageSize: 20, slaAlertState: undefined });
    await waitFor(() => expect(screen.queryByTestId("task-list-more")).not.toBeInTheDocument());
  });
});
