import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskListPage } from "./HistoryPages";

const loadTaskInbox = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({ user: { groups: ["QA"] } as unknown }));

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: authState.user }) }));

vi.mock("../../lib/taskInbox", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/taskInbox")>();
  return { ...actual, loadTaskInbox: (...args: unknown[]) => loadTaskInbox(...args) };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TaskListPage", () => {
  it("role không phải Sales: tiêu đề «Công việc» và cảnh báo tiếng Việt khi API 403", async () => {
    authState.user = { groups: ["QA"] };
    loadTaskInbox.mockResolvedValue({ rows: [], quotationListForbidden: true });
    render(
      <MemoryRouter>
        <TaskListPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Công việc" })).toBeTruthy();
    expect(await screen.findByText(/Bạn chưa có quyền xem toàn bộ báo giá/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/task inbox/i);
  });
});
