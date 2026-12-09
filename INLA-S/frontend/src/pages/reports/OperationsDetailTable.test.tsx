import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { WorkflowStatus } from "../../api/quotations";
import { OperationsDetailTable } from "./ReportShared";
import type { OpsDetailRow } from "./reportMappers";

const auth = { user: null as AuthUser | null };

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

function signIn(role: string, email: string) {
  auth.user = { email, username: email, name: "U", initials: "U", groups: [role], role, level: "" };
}

function row(code: string, workflowStatus: WorkflowStatus, salesOwnerUsername = "sales.a@inla.vn"): OpsDetailRow {
  return {
    code,
    customerName: "KH",
    cycleType: "new",
    workflowStatus,
    salesOwnerUsername,
    slaState: "normal",
    processedLabel: "—",
  };
}

function hrefOf(code: string): string | null {
  return screen.getByRole("link", { name: code }).getAttribute("href");
}

afterEach(() => {
  cleanup();
  auth.user = null;
});

describe("OperationsDetailTable — link mã báo giá", () => {
  it("Sales chủ mở báo giá rejected / approved ở tab Kết quả, giống Danh sách báo giá", () => {
    signIn("SALES", "sales.a@inla.vn");
    render(
      <MemoryRouter>
        <OperationsDetailTable
          rows={[
            row("QUO-261209-123-001", "rejected"),
            row("QUO-261209-123-002", "approved"),
            row("QUO-261209-123-003", "qa_rnd_review"),
            row("QUO-261209-963-004", "rejected", "sales.b@inla.vn"),
          ]}
        />
      </MemoryRouter>,
    );
    expect(hrefOf("QUO-261209-123-001")).toBe("/quotations/QUO-261209-123-001/closing");
    expect(hrefOf("QUO-261209-123-002")).toBe("/quotations/QUO-261209-123-002/closing");
    expect(hrefOf("QUO-261209-123-003")).toBe("/quotations/QUO-261209-123-003");
    // Không phải chủ báo giá: trang xem mặc định.
    expect(hrefOf("QUO-261209-963-004")).toBe("/quotations/QUO-261209-963-004");
  });

  it("Vai trò khác Sales mở trang xem mặc định cho báo giá rejected", () => {
    signIn("DIRECTOR", "director@inla.vn");
    render(
      <MemoryRouter>
        <OperationsDetailTable rows={[row("QUO-261209-123-001", "rejected")]} />
      </MemoryRouter>,
    );
    expect(hrefOf("QUO-261209-123-001")).toBe("/quotations/QUO-261209-123-001");
  });
});
