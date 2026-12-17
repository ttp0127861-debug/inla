import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import type { WorkflowStatus } from "../../api/quotations";
import { QuotationCloneCell, QuotationDeleteDraftDialog, QuotationDraftDeleteCell } from "./quotationListUi";

const deleteQuotation = vi.hoisted(() => vi.fn());
vi.mock("../../api/quotations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/quotations")>()),
  deleteQuotation,
}));

const ownerEmail = "sales@example.com";

function userWith(groups: string[], email = ownerEmail): AuthUser {
  return {
    email,
    username: "sales.user",
    name: "Sales",
    initials: "S",
    groups,
    role: groups[0] ?? "USER",
    level: "",
  };
}

function renderIcons(status: WorkflowStatus, groups: string[], salesOwnerUsername = ownerEmail) {
  render(
    <MemoryRouter>
      <QuotationCloneCell
        quotation={{ code: "QUO-260101-963-01", workflowStatus: status, salesOwnerUsername }}
        user={userWith(groups)}
      />
      <QuotationDraftDeleteCell
        quotation={{ code: "QUO-260101-963-01", workflowStatus: status, salesOwnerUsername }}
        user={userWith(groups)}
        onRequestDelete={() => undefined}
      />
    </MemoryRouter>,
  );
}

function cloneLink() {
  return screen.queryByRole("link", { name: "Sao chép" });
}

function deleteButton() {
  return screen.queryByRole("button", { name: "Xóa nháp" });
}

const nonDraftStatuses = [
  "qa_rnd_review",
  "executor_consolidation",
  "approved",
  "rejected",
  "cancelled",
] as const satisfies readonly WorkflowStatus[];

describe("list row clone and delete icons", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows clone and delete for the SALES owner of a draft", () => {
    renderIcons("draft", ["SALES"]);
    expect(cloneLink()).toHaveAttribute("href", "/quotations/clone?source=QUO-260101-963-01");
    expect(deleteButton()).toBeInTheDocument();
  });

  it("shows neither icon on someone else's draft", () => {
    renderIcons("draft", ["SALES"], "other@example.com");
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it("shows neither icon for ADMIN on a draft", () => {
    renderIcons("draft", ["ADMIN"], "admin@example.com");
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it("shows clone and delete for ADMIN+SALES when they own the draft", () => {
    renderIcons("draft", ["ADMIN", "SALES"]);
    expect(cloneLink()).toBeInTheDocument();
    expect(deleteButton()).toBeInTheDocument();
  });

  it("shows neither icon for ADMIN+SALES on a draft they do not own", () => {
    renderIcons("draft", ["SALES", "ADMIN"], "other@example.com");
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it.each(nonDraftStatuses)("shows no icon for SALES on %s, even the owner", (status) => {
    renderIcons(status, ["SALES"]);
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it.each(nonDraftStatuses)("shows only clone for ADMIN on %s", (status) => {
    renderIcons(status, ["ADMIN"]);
    expect(cloneLink()).toHaveAttribute("href", "/quotations/clone?source=QUO-260101-963-01");
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it("shows clone on a non-draft for ADMIN who also has SALES, not for SALES with other groups", () => {
    renderIcons("approved", ["ADMIN", "SALES"], "other@example.com");
    expect(cloneLink()).toBeInTheDocument();
    cleanup();
    renderIcons("approved", ["QA", "SALES"], "other@example.com");
    expect(cloneLink()).not.toBeInTheDocument();
  });

  it("hides both icons for QA, R&D, EXECUTOR, ACCOUNTING and DIRECTOR", () => {
    for (const group of ["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR"] as const) {
      cleanup();
      renderIcons("approved", [group]);
      expect(cloneLink()).not.toBeInTheDocument();
      expect(deleteButton()).not.toBeInTheDocument();
      cleanup();
      renderIcons("draft", [group]);
      expect(cloneLink()).not.toBeInTheDocument();
      expect(deleteButton()).not.toBeInTheDocument();
    }
  });

  it("hides both icons when the group string is not exactly SALES or ADMIN", () => {
    renderIcons("approved", ["sales"]);
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
    cleanup();
    renderIcons("approved", ["admin"]);
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
    cleanup();
    renderIcons("draft", ["sales"]);
    expect(cloneLink()).not.toBeInTheDocument();
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it("puts clone and delete in the draft row, clone alone in the non-draft row when the page renders a list", () => {
    render(
      <MemoryRouter>
        <table>
          <tbody>
            <tr>
              <td>QUO-261201-963-01</td>
              <td>
                <QuotationCloneCell
                  quotation={{ code: "QUO-261201-963-01", workflowStatus: "draft", salesOwnerUsername: ownerEmail }}
                  user={userWith(["SALES"])}
                />
                <QuotationDraftDeleteCell
                  quotation={{ code: "QUO-261201-963-01", workflowStatus: "draft", salesOwnerUsername: ownerEmail }}
                  user={userWith(["SALES"])}
                  onRequestDelete={() => undefined}
                />
              </td>
            </tr>
            <tr>
              <td>QUO-261201-963-03</td>
              <td>
                <QuotationCloneCell
                  quotation={{ code: "QUO-261201-963-03", workflowStatus: "approved", salesOwnerUsername: ownerEmail }}
                  user={userWith(["ADMIN"])}
                />
                <QuotationDraftDeleteCell
                  quotation={{ code: "QUO-261201-963-03", workflowStatus: "approved", salesOwnerUsername: ownerEmail }}
                  user={userWith(["SALES"])}
                  onRequestDelete={() => undefined}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </MemoryRouter>,
    );

    const draftRow = screen.getByRole("row", { name: /QUO-261201-963-01/ });
    const liveRow = screen.getByRole("row", { name: /QUO-261201-963-03/ });
    expect(within(draftRow).getByRole("link", { name: "Sao chép" })).toHaveAttribute(
      "href",
      "/quotations/clone?source=QUO-261201-963-01",
    );
    expect(within(draftRow).getByRole("button", { name: "Xóa nháp" })).toBeInTheDocument();
    expect(within(liveRow).getByRole("link", { name: "Sao chép" })).toHaveAttribute(
      "href",
      "/quotations/clone?source=QUO-261201-963-03",
    );
    expect(within(liveRow).queryByRole("button", { name: "Xóa nháp" })).not.toBeInTheDocument();
  });
});

describe("xóa nháp: quyền theo role và hộp xác nhận", () => {
  afterEach(() => {
    cleanup();
    deleteQuotation.mockReset();
  });

  it.each(["ADMIN", "DIRECTOR", "QA", "R&D", "ACCOUNTING", "EXECUTOR"])(
    "F2/F3 %s: không có nút «Xóa nháp» trên nháp (chỉ Sales chủ xóa được)",
    (group) => {
      renderIcons("draft", [group]);
      expect(deleteButton()).not.toBeInTheDocument();
    },
  );

  it("F4 Hủy trong hộp xác nhận: không gọi DELETE, đóng hộp", () => {
    const onClose = vi.fn();
    const onDeleted = vi.fn();
    render(<QuotationDeleteDraftDialog target={{ code: "QUO-260101-963-01" }} onClose={onClose} onDeleted={onDeleted} />);
    expect(screen.getByRole("heading", { name: "Xác nhận xóa nháp" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(deleteQuotation).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
