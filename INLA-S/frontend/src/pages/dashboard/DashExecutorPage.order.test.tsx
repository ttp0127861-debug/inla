import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { QuotationTableRow } from "../../lib/quotationMappers";
import { DashExecutorPage } from "./DashboardPages";

const listQuotations = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    user: {
      email: "exec@example.com",
      username: "exec",
      name: "Exec",
      initials: "E",
      groups: ["EXECUTOR"],
      role: "EXECUTOR",
      level: "",
    } satisfies AuthUser,
  }),
}));

vi.mock("../../api/quotations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/quotations")>();
  return {
    ...actual,
    listQuotations: (params: unknown, options?: unknown) => listQuotations(params, options),
    listTaskInbox: () => Promise.resolve({ tasks: [], total: 0, page: 1, pageSize: 1 }),
  };
});

function quotation(code: string, createdAt: string): QuotationTableRow {
  return {
    code,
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

describe("executor dashboard row order", () => {
  it("shows work rows in API order without sorting by createdAt", async () => {
    listQuotations.mockResolvedValue({
      quotations: [
        quotation("QUO-200101-963-01", "2020-01-01T00:00:00.000Z"),
        quotation("QUO-260601-963-01", "2026-06-01T00:00:00.000Z"),
      ],
      page: 1,
      pageSize: 20,
      total: 2,
    });

    render(
      <MemoryRouter>
        <DashExecutorPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("link").map((link) => link.textContent)).toEqual(["QUO-200101-963-01", "QUO-260601-963-01"]);
    expect(screen.queryByRole("link", { name: "Xem tất cả" })).not.toBeInTheDocument();
  });
});
