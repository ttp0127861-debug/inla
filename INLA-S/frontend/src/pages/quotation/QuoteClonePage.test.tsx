import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getDetail: vi.fn(),
  clone: vi.fn(),
  options: vi.fn(),
  groups: ["SALES"] as string[],
}));

vi.mock("../../api/quotations", async (original) => ({
  ...(await original<typeof import("../../api/quotations")>()),
  getQuotation: state.getDetail,
  cloneQuotation: state.clone,
  getCloneOptions: state.options,
}));
vi.mock("./QuotePages", () => ({ QuoteListPage: () => null, QuoteRequestPage: () => null }));
vi.mock("./QuotationLayout", () => ({ QuotationLayout: () => null }));
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ status: "authenticated", user: { groups: state.groups } }),
}));

import { QuotationsApiError } from "../../api/quotations";
import { ToastHost } from "../../components/ui/ToastHost";
import { QuoteClonePage } from "./QuoteFlows";

const SRC = "QUO-261201-963-001";
const NEW_CODE = "QUO-261217-111-002";

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname}</div>;
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/quotations/clone" element={<QuoteClonePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

function detail(over: { workflowStatus?: string; snapshotName?: string | null; customerName?: string | null } = {}) {
  const snapshot =
    over.snapshotName === undefined ? { customerName: "Khách Snapshot" } : over.snapshotName === null ? null : { customerName: over.snapshotName };
  return {
    quotation: {
      code: SRC,
      workflowStatus: over.workflowStatus ?? "draft",
      ...(over.customerName === undefined ? {} : { customerName: over.customerName }),
    },
    customerSnapshot: snapshot,
  };
}

const STEPS = [
  { step: "sales_draft", resultStatus: "draft" },
  { step: "sales_submitted", resultStatus: "qa_rnd_review" },
  { step: "qa_rnd", resultStatus: "executor_consolidation" },
];

const cloneBtn = () => screen.getByRole("button", { name: "Sao chép" }) as HTMLButtonElement;
const errorP = () => document.querySelector("p.text-\\[\\#b91c1c\\]");

function asSales() {
  state.groups = ["SALES"];
  state.getDetail.mockResolvedValue(detail({ workflowStatus: "draft" }));
}
function asAdmin() {
  state.groups = ["ADMIN"];
  state.getDetail.mockResolvedValue(detail({ workflowStatus: "approved" }));
  state.options.mockResolvedValue({ steps: STEPS });
}

afterEach(() => {
  cleanup();
  state.getDetail.mockReset();
  state.clone.mockReset();
  state.options.mockReset();
  state.groups = ["SALES"];
});

describe("QuoteClonePage — chung", () => {
  it("F-001 không có ?source= thì không gọi API, khóa nút, ô khách «—»", () => {
    renderAt("/quotations/clone");
    expect(state.getDetail).not.toHaveBeenCalled();
    expect(cloneBtn().disabled).toBe(true);
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("F-002 source sai định dạng mã thì coi như thiếu", () => {
    renderAt("/quotations/clone?source=ABC-123");
    expect(state.getDetail).not.toHaveBeenCalled();
    expect(cloneBtn().disabled).toBe(true);
  });

  it("F-003 source mã hóa URL được giải mã trước khi tải", async () => {
    asSales();
    renderAt("/quotations/clone?source=QUO%2D261201%2D963%2D001");
    await waitFor(() => expect(state.getDetail).toHaveBeenCalledWith(SRC));
  });

  it("F-007 tải nguồn lỗi 404 thì hiện thông điệp và khóa nút", async () => {
    state.getDetail.mockRejectedValue(new QuotationsApiError(404, "NOT_FOUND", "x"));
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findByText("Không tìm thấy báo giá.")).toBeTruthy();
    expect(cloneBtn().disabled).toBe(true);
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("F-011 nút Hủy và Đóng dẫn về /quotations", async () => {
    asSales();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    expect(screen.getByRole("link", { name: "Hủy" }).getAttribute("href")).toBe("/quotations");
    expect(screen.getByRole("link", { name: "Đóng" }).getAttribute("href")).toBe("/quotations");
    expect(screen.getByRole("heading", { name: "Sao chép báo giá" })).toBeTruthy();
  });
});

describe("QuoteClonePage — Sales", () => {
  it("F-004 nguồn nháp: hiện mã nguồn, tên khách snapshot, nút khóa lúc tải rồi bật, không gọi clone-options", async () => {
    let resolve!: (v: unknown) => void;
    state.getDetail.mockReturnValue(new Promise((r) => (resolve = r)));
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(cloneBtn().disabled).toBe(true);
    resolve(detail());
    expect(await screen.findByText("Khách Snapshot")).toBeTruthy();
    expect(screen.getByText(SRC)).toBeTruthy();
    expect(cloneBtn().disabled).toBe(false);
    expect(errorP()).toBeNull();
    expect(state.options).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("F-004b mô tả popup nói tệp đính kèm của Sales được sao chép (không còn câu «không được sao chép»)", async () => {
    asSales();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    expect(screen.getByText(/tệp đính kèm của Sales được sao chép/)).toBeTruthy();
    expect(screen.queryByText(/không được sao chép/)).toBeNull();
  });

  it("F-005 tên khách dự phòng: customerName khi không có snapshot, «—» khi không có cả hai", async () => {
    state.groups = ["SALES"];
    state.getDetail.mockResolvedValueOnce(detail({ snapshotName: null, customerName: "Khách Header" }));
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findByText("Khách Header")).toBeTruthy();
    cleanup();
    state.getDetail.mockResolvedValueOnce(detail({ snapshotName: null }));
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("F-006 nguồn không phải nháp thì báo lỗi, khóa nút, không gọi clone", async () => {
    state.groups = ["SALES"];
    state.getDetail.mockResolvedValue(detail({ workflowStatus: "approved" }));
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findByText("Sales chỉ sao chép được báo giá nháp của chính mình.")).toBeTruthy();
    expect(cloneBtn().disabled).toBe(true);
    expect(screen.queryByText("Khách Snapshot")).toBeNull();
    await user.click(cloneBtn());
    expect(state.clone).not.toHaveBeenCalled();
  });

  it("F-008 xác nhận: gọi cloneQuotation một lần, không gửi copyThroughStep, rồi sang form sửa bản nháp mới", async () => {
    asSales();
    state.clone.mockResolvedValue({ quotation: { code: NEW_CODE, workflowStatus: "draft" } });
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}/edit`));
    expect(state.clone).toHaveBeenCalledTimes(1);
    expect(state.clone).toHaveBeenCalledWith(SRC, undefined);
  });

  it("tệp mất trên kho: vẫn sang bản sao và cảnh báo tên tệp", async () => {
    asSales();
    state.clone.mockResolvedValue({
      quotation: { code: NEW_CODE, workflowStatus: "draft" },
      missingAttachments: [{ lineNumber: 2, section: "sales", fileName: "ban-ve.pdf" }],
    });
    const user = userEvent.setup();
    render(<ToastHost />);
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}/edit`));
    expect(screen.getByText(/ban-ve\.pdf \(dòng 2\)/)).toBeTruthy();
  });

  it("F-009 khi đang gửi nút khóa; bấm hai lần chỉ gọi API một lần", async () => {
    asSales();
    let resolve!: (v: unknown) => void;
    state.clone.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    await user.click(cloneBtn());
    expect(cloneBtn().disabled).toBe(true);
    await user.click(cloneBtn());
    expect(state.clone).toHaveBeenCalledTimes(1);
    resolve({ quotation: { code: NEW_CODE, workflowStatus: "draft" } });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}/edit`));
  });

  it.each([
    ["409", new QuotationsApiError(409, "CONFLICT", "Customer or contact no longer exists."), "Khách hàng hoặc người liên hệ không còn tồn tại."],
    ["403", new QuotationsApiError(403, "FORBIDDEN", "x"), "Bạn không có quyền thực hiện thao tác này."],
    ["400", new QuotationsApiError(400, "VALIDATION_ERROR", ""), "Dữ liệu không hợp lệ. Kiểm tra các trường bắt buộc."],
    ["mạng", new QuotationsApiError(0, "NETWORK", "Không kết nối được máy chủ báo giá."), "Không kết nối được máy chủ báo giá."],
    ["lạ", new Error("boom"), "Không thể hoàn tất thao tác. Vui lòng thử lại."],
  ])("F-010 cloneQuotation lỗi %s thì hiện thông điệp, bật lại nút, không điều hướng", async (_name, err, msg) => {
    asSales();
    state.clone.mockRejectedValue(err);
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    await user.click(cloneBtn());
    expect(await screen.findByText(msg)).toBeTruthy();
    expect(cloneBtn().disabled).toBe(false);
    expect(screen.queryByTestId("where")).toBeNull();
  });
});

describe("QuoteClonePage — ADMIN", () => {
  it("F-013 hiện các bước từ clone-options kèm trạng thái bản sao; nút khóa tới khi chọn bước", async () => {
    asAdmin();
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findAllByRole("radio")).toHaveLength(3);
    expect(state.options).toHaveBeenCalledWith(SRC);
    expect(screen.getByText(/Sales đã gửi.*bản sao: QA \/ R&D đánh giá/)).toBeTruthy();
    expect(cloneBtn().disabled).toBe(true);
  });

  it("F-013b mô tả popup nói tệp đính kèm đi theo các bước đã chọn (không còn câu «không được sao chép»)", async () => {
    asAdmin();
    renderAt(`/quotations/clone?source=${SRC}`);
    await screen.findAllByRole("radio");
    expect(screen.getByText(/dữ liệu và tệp đính kèm từ đầu đến hết bước bạn chọn/)).toBeTruthy();
    expect(screen.queryByText(/không được sao chép/)).toBeNull();
  });

  it("F-014 chọn bước rồi sao chép: gửi copyThroughStep, bản sao không phải nháp thì sang chi tiết", async () => {
    asAdmin();
    state.clone.mockResolvedValue({ quotation: { code: NEW_CODE, workflowStatus: "qa_rnd_review" } });
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    const radios = await screen.findAllByRole("radio");
    await user.click(radios[1]);
    expect(cloneBtn().disabled).toBe(false);
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}`));
    expect(state.clone).toHaveBeenCalledWith(SRC, { copyThroughStep: "sales_submitted" });
  });

  it("F-015 chọn bước sales_draft thì vào chi tiết bản sao (ADMIN không sửa nháp)", async () => {
    asAdmin();
    state.clone.mockResolvedValue({ quotation: { code: NEW_CODE, workflowStatus: "draft" } });
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await user.click((await screen.findAllByRole("radio"))[0]);
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}`));
    expect(state.clone).toHaveBeenCalledWith(SRC, { copyThroughStep: "sales_draft" });
  });

  it("F-016 nguồn là nháp thì báo lỗi, không gọi clone-options, khóa nút", async () => {
    state.groups = ["ADMIN"];
    state.getDetail.mockResolvedValue(detail({ workflowStatus: "draft" }));
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findByText("Admin không sao chép được báo giá nháp.")).toBeTruthy();
    expect(state.options).not.toHaveBeenCalled();
    expect(cloneBtn().disabled).toBe(true);
  });

  it("F-017 clone-options lỗi 403 thì hiện thông điệp và khóa nút", async () => {
    state.groups = ["ADMIN"];
    state.getDetail.mockResolvedValue(detail({ workflowStatus: "approved" }));
    state.options.mockRejectedValue(new QuotationsApiError(403, "FORBIDDEN", "x"));
    renderAt(`/quotations/clone?source=${SRC}`);
    expect(await screen.findByText("Bạn không có quyền thực hiện thao tác này.")).toBeTruthy();
    expect(cloneBtn().disabled).toBe(true);
  });

  it("F-018 clone lỗi 409 (bước chưa qua) thì hiện thông điệp, giữ lựa chọn, bật lại nút", async () => {
    asAdmin();
    state.clone.mockRejectedValue(new QuotationsApiError(409, "CONFLICT", "The source quotation has not completed this step."));
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await user.click((await screen.findAllByRole("radio"))[2]);
    await user.click(cloneBtn());
    expect(await screen.findByText("Bước nguồn chưa hoàn tất.")).toBeTruthy();
    expect((screen.getAllByRole("radio")[2] as HTMLInputElement).checked).toBe(true);
    expect(cloneBtn().disabled).toBe(false);
  });
});

describe("QuoteClonePage — vừa ADMIN vừa SALES (chế độ theo trạng thái nguồn, không theo vai)", () => {
  it("F-019 nguồn nháp: chạy đường Sales — không gọi clone-options, không có radio, clone không copyThroughStep, vào /edit", async () => {
    state.groups = ["ADMIN", "SALES"];
    state.getDetail.mockResolvedValue(detail({ workflowStatus: "draft" }));
    state.clone.mockResolvedValue({ quotation: { code: NEW_CODE, workflowStatus: "draft" } });
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    await waitFor(() => expect(cloneBtn().disabled).toBe(false));
    expect(state.options).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).toBeNull();
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}/edit`));
    expect(state.clone).toHaveBeenCalledWith(SRC, undefined);
  });

  it("F-020 nguồn không phải nháp: chạy đường ADMIN — chọn bước, gửi copyThroughStep, vào chi tiết", async () => {
    state.groups = ["ADMIN", "SALES"];
    state.getDetail.mockResolvedValue(detail({ workflowStatus: "approved" }));
    state.options.mockResolvedValue({ steps: STEPS });
    state.clone.mockResolvedValue({ quotation: { code: NEW_CODE, workflowStatus: "qa_rnd_review" } });
    const user = userEvent.setup();
    renderAt(`/quotations/clone?source=${SRC}`);
    const radios = await screen.findAllByRole("radio");
    expect(cloneBtn().disabled).toBe(true);
    await user.click(radios[1]);
    await user.click(cloneBtn());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/quotations/${NEW_CODE}`));
    expect(state.clone).toHaveBeenCalledWith(SRC, { copyThroughStep: "sales_submitted" });
  });
});
