import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import { DashQaPage } from "./DashboardPages";

const listQuotations = vi.hoisted(() => vi.fn());
const listTaskInbox = vi.hoisted(() => vi.fn());
const user = vi.hoisted(() => ({
  email: "qa@example.com",
  username: "qa",
  name: "QA",
  initials: "Q",
  groups: ["QA"],
  role: "QA",
  level: "",
}));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user: user as AuthUser }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: () => listQuotations(),
    listTaskInbox: (params: unknown) => listTaskInbox(params),
  };
});

const LABELS = { pending: "Báo giá (trừ nháp)", warning: "Gần đến hạn (task)", overdue: "Quá hạn (task)" };
type Key = keyof typeof LABELS;

const tile = (key: Key) => screen.getByText(LABELS[key]).closest("article")!;

/** Mọi API trả 5, riêng ô `broken` dùng `outcome`. */
function renderQa(broken: Key, outcome: () => Promise<never>) {
  listQuotations.mockImplementation(() =>
    broken === "pending" ? outcome() : Promise.resolve({ quotations: [], total: 5, page: 1, pageSize: 20 }),
  );
  listTaskInbox.mockImplementation((params: { slaAlertState: Key }) =>
    params.slaAlertState === broken ? outcome() : Promise.resolve({ tasks: [], total: 5, page: 1, pageSize: 1 }),
  );
  render(
    <MemoryRouter>
      <DashQaPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  listQuotations.mockReset();
  listTaskInbox.mockReset();
});

describe("QA dashboard khi một API lỗi hoặc treo", () => {
  const keys = Object.keys(LABELS) as Key[];

  it.each(keys)("%s lỗi: chỉ ô đó hiện «—»", async (broken) => {
    renderQa(broken, () => Promise.reject(new Error("500")));

    await waitFor(() => expect(within(tile(broken)).getByText("—")).toBeInTheDocument());
    for (const key of keys.filter((k) => k !== broken)) {
      await waitFor(() => expect(within(tile(key)).getByText("5")).toBeInTheDocument());
    }
  });

  it.each(keys)("%s treo: chỉ ô đó còn đang tải", async (broken) => {
    renderQa(broken, () => new Promise<never>(() => {}));

    for (const key of keys.filter((k) => k !== broken)) {
      await waitFor(() => expect(within(tile(key)).getByText("5")).toBeInTheDocument());
    }
    expect(tile(broken)).toHaveAttribute("aria-busy", "true");
  });
});
