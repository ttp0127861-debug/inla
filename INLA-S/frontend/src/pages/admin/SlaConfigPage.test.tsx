import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SlaConfigurationListResponse } from "../../api/slaConfig";
import { HttpRequestError } from "../../api/http";
import { SlaConfigPage } from "./SlaConfigPage";
import { SLA_MESSAGES, parseEffectiveInput, parseHoursInput } from "../../lib/slaConfigForm";

const fetchList = vi.hoisted(() => vi.fn());
const createVersion = vi.hoisted(() => vi.fn());
const fetchHistory = vi.hoisted(() => vi.fn());

vi.mock("../../api/slaConfig", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/slaConfig")>();
  return {
    ...actual,
    fetchSlaConfigurations: () => fetchList(),
    createSlaConfiguration: (body: unknown) => createVersion(body),
    fetchSlaConfigurationHistory: (taskType?: unknown) => fetchHistory(taskType),
  };
});

const version = (id: number, taskType: "qa_rnd_review" | "executor_consolidation", newHours: number, resubmitHours: number, effectiveFrom: string) => ({
  id,
  taskType,
  newHours,
  resubmitHours,
  effectiveFrom,
  createdBy: "test.admin@inla.vn",
  createdAt: "2026-12-01T00:00:00.000Z",
});

const LIST: SlaConfigurationListResponse = {
  warningThresholdPercent: 50,
  items: [
    {
      taskType: "qa_rnd_review",
      current: version(3, "qa_rnd_review", 5, 2, "2026-12-01T01:00:00.000Z"),
      scheduled: [version(4, "qa_rnd_review", 6.5, 3, "2027-01-01T01:00:00.000Z")],
    },
    { taskType: "executor_consolidation", current: version(2, "executor_consolidation", 2, 2, "2026-12-01T01:00:00.000Z"), scheduled: [] },
  ],
};

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/sla" element={<SlaConfigPage />} />
        <Route path="/admin/sla/edit" element={<SlaConfigPage modal="edit" />} />
        <Route path="/admin/sla/history" element={<SlaConfigPage modal="history" />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  fetchList.mockReset();
  createVersion.mockReset();
  fetchHistory.mockReset();
});

describe("SlaConfigPage (ADM-06)", () => {
  it("hiển thị 2 công đoạn từ API (không còn mock 4 công đoạn cũ), giờ hiện hành và thay đổi đã lên lịch", async () => {
    fetchList.mockResolvedValue(LIST);
    renderAt("/admin/sla");
    await screen.findByText("QA / R&D đánh giá");
    const rows = screen.getAllByRole("row");
    // 1 dòng tiêu đề + 2 công đoạn
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("QA / R&D đánh giá")).toBeTruthy();
    expect(within(rows[1]).getByText("QA, R&D")).toBeTruthy();
    expect(within(rows[1]).getByText("5,0")).toBeTruthy();
    expect(within(rows[1]).getByText(/Mới 6,5 giờ, Re-submit 3,0 giờ/)).toBeTruthy();
    expect(within(rows[2]).getByText("Tổng hợp báo giá")).toBeTruthy();
    expect(within(rows[2]).getByText("Trưởng phòng Kế hoạch")).toBeTruthy();
    expect(screen.queryByText("Tiếp nhận")).toBeNull();
    expect(screen.getByText(/cố định ở mức 50%/)).toBeTruthy();
  });

  it("lỗi tải (vd. 403) → hiển thị thông báo, không có dòng dữ liệu", async () => {
    fetchList.mockRejectedValue(new HttpRequestError(403, "FORBIDDEN", "Only ADMIN"));
    renderAt("/admin/sla");
    expect(await screen.findByText("Chỉ Quản trị viên được xem và sửa cấu hình SLA.")).toBeTruthy();
  });
});

describe("Sửa cấu hình SLA (ADM-07)", () => {
  it("điền sẵn giá trị hiện hành; lưu ngay → POST không có effectiveFrom, tải lại bảng, đóng modal", async () => {
    fetchList.mockResolvedValue(LIST);
    createVersion.mockResolvedValue({ configuration: version(9, "qa_rnd_review", 7, 2.5, "2026-12-08T00:00:00.000Z") });
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    expect(await screen.findByText("Sửa cấu hình SLA — QA / R&D đánh giá")).toBeTruthy();
    const newHours = (await screen.findByTestId("sla-new-hours")) as HTMLInputElement;
    expect(newHours.value).toBe("5");
    fireEvent.change(newHours, { target: { value: "7" } });
    fireEvent.change(screen.getByTestId("sla-resubmit-hours"), { target: { value: "2,5" } });
    fireEvent.click(screen.getByTestId("sla-save"));
    await waitFor(() => expect(createVersion).toHaveBeenCalledTimes(1));
    expect(createVersion).toHaveBeenCalledWith({ taskType: "qa_rnd_review", newHours: 7, resubmitHours: 2.5, effectiveFrom: null });
    await waitFor(() => expect(screen.queryByText("Sửa cấu hình SLA — QA / R&D đánh giá")).toBeNull());
    expect(fetchList).toHaveBeenCalledTimes(2);
  });

  it("giờ trống / ≤ 0 → thông báo §9.4, không gọi API", async () => {
    fetchList.mockResolvedValue(LIST);
    renderAt("/admin/sla/edit?taskType=executor_consolidation");
    const newHours = await screen.findByTestId("sla-new-hours");
    fireEvent.change(newHours, { target: { value: "" } });
    fireEvent.change(screen.getByTestId("sla-resubmit-hours"), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("sla-save"));
    expect(await screen.findByText(SLA_MESSAGES.durationRequired)).toBeTruthy();
    expect(screen.getByText(SLA_MESSAGES.durationPositive)).toBeTruthy();
    expect(createVersion).not.toHaveBeenCalled();
  });

  it("chọn «Từ thời điểm» mà không nhập → bắt chọn thời điểm; nhập tương lai → gửi ISO có múi giờ", async () => {
    fetchList.mockResolvedValue(LIST);
    createVersion.mockResolvedValue({ configuration: version(10, "qa_rnd_review", 5, 2, "2027-02-01T01:00:00.000Z") });
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    await screen.findByTestId("sla-new-hours");
    fireEvent.click(screen.getByLabelText("Từ thời điểm"));
    fireEvent.click(screen.getByTestId("sla-save"));
    expect(await screen.findByText(SLA_MESSAGES.effectiveRequired)).toBeTruthy();
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const local = new Date(future.getTime() - future.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    fireEvent.change(screen.getByTestId("sla-effective-at"), { target: { value: local } });
    fireEvent.click(screen.getByTestId("sla-save"));
    await waitFor(() => expect(createVersion).toHaveBeenCalledTimes(1));
    const body = createVersion.mock.calls[0][0] as { effectiveFrom: string };
    expect(body.effectiveFrom).toMatch(/Z$/);
    expect(new Date(body.effectiveFrom).getTime()).toBe(new Date(local).getTime());
  });

  it("API lỗi → hiện thông báo, modal vẫn mở", async () => {
    fetchList.mockResolvedValue(LIST);
    createVersion.mockRejectedValue(new HttpRequestError(400, "VALIDATION_ERROR", "effectiveFrom must not be in the past."));
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    await screen.findByTestId("sla-new-hours");
    fireEvent.click(screen.getByTestId("sla-save"));
    expect(await screen.findByText("effectiveFrom must not be in the past.")).toBeTruthy();
    expect(screen.getByText("Sửa cấu hình SLA — QA / R&D đánh giá")).toBeTruthy();
  });

  it("tải cấu hình lỗi → modal hiện thông báo và «Thử lại»; thử lại thành công thì hiện form", async () => {
    fetchList.mockRejectedValueOnce(new HttpRequestError(500, "INTERNAL_ERROR", "Lỗi máy chủ.")).mockResolvedValue(LIST);
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    const retry = await screen.findByTestId("sla-retry");
    const modal = retry.closest("section") as HTMLElement;
    expect(within(modal).getByRole("alert").textContent).toBeTruthy();
    expect(within(modal).queryByText("Đang tải cấu hình...")).toBeNull();
    fireEvent.click(retry);
    const newHours = (await screen.findByTestId("sla-new-hours")) as HTMLInputElement;
    expect(newHours.value).toBe("5");
    expect(screen.queryByTestId("sla-retry")).toBeNull();
    expect(fetchList).toHaveBeenCalledTimes(2);
  });

  it("taskType sai trên URL → báo không tìm thấy công đoạn", async () => {
    fetchList.mockResolvedValue(LIST);
    renderAt("/admin/sla/edit?taskType=director_review");
    expect(await screen.findByText("Không tìm thấy công đoạn cần sửa.")).toBeTruthy();
  });
});

describe("SLA-A9 validation form Sửa: thông báo đúng ô, không gọi API", () => {
  const labelOf = (testId: string) => screen.getByTestId(testId).closest("label") as HTMLElement;

  it("SLA-A9 giờ sai (trống, 0, âm, chữ, 3 chữ số thập phân, > 8760) báo dưới đúng ô Mới, ô Re-submit không lỗi; ô Re-submit lỗi riêng", async () => {
    fetchList.mockResolvedValue(LIST);
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    const newHours = await screen.findByTestId("sla-new-hours");
    const cases: [string, string][] = [
      ["", SLA_MESSAGES.durationRequired],
      ["0", SLA_MESSAGES.durationPositive],
      ["-1", SLA_MESSAGES.durationPositive],
      ["abc", SLA_MESSAGES.durationFormat],
      ["1,234", SLA_MESSAGES.durationFormat],
      ["8761", SLA_MESSAGES.durationMax],
    ];
    for (const [value, message] of cases) {
      fireEvent.change(newHours, { target: { value } });
      fireEvent.click(screen.getByTestId("sla-save"));
      expect(await within(labelOf("sla-new-hours")).findByText(message), `Mới «${value}»`).toBeTruthy();
      expect(within(labelOf("sla-resubmit-hours")).queryByText(message), `Re-submit không lỗi khi Mới «${value}»`).toBeNull();
    }
    fireEvent.change(newHours, { target: { value: "5" } });
    fireEvent.change(screen.getByTestId("sla-resubmit-hours"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("sla-save"));
    expect(await within(labelOf("sla-resubmit-hours")).findByText(SLA_MESSAGES.durationRequired)).toBeTruthy();
    expect(within(labelOf("sla-new-hours")).queryByText(/Thời lượng SLA/)).toBeNull();
    expect(createVersion).not.toHaveBeenCalled();
  });

  it("SLA-A9 hiệu lực trống / quá khứ / quá 1 năm báo dưới ô thời điểm, không gọi API; «,» thập phân gửi đúng số", async () => {
    fetchList.mockResolvedValue(LIST);
    createVersion.mockResolvedValue({ configuration: version(11, "qa_rnd_review", 5, 2, "2026-12-08T00:00:00.000Z") });
    renderAt("/admin/sla/edit?taskType=qa_rnd_review");
    await screen.findByTestId("sla-new-hours");
    fireEvent.click(screen.getByLabelText("Từ thời điểm"));
    const at = screen.getByTestId("sla-effective-at");
    const cases: [string, string][] = [
      ["", SLA_MESSAGES.effectiveRequired],
      ["2020-01-01T08:00", SLA_MESSAGES.effectivePast],
      ["2099-01-01T08:00", SLA_MESSAGES.effectiveTooFar],
    ];
    for (const [value, message] of cases) {
      fireEvent.change(at, { target: { value } });
      fireEvent.click(screen.getByTestId("sla-save"));
      expect(await within(labelOf("sla-effective-at")).findByText(message), `Hiệu lực «${value}»`).toBeTruthy();
    }
    expect(createVersion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Áp dụng ngay khi lưu"));
    fireEvent.change(screen.getByTestId("sla-new-hours"), { target: { value: "5,0" } });
    fireEvent.change(screen.getByTestId("sla-resubmit-hours"), { target: { value: "2,5" } });
    fireEvent.click(screen.getByTestId("sla-save"));
    await waitFor(() => expect(createVersion).toHaveBeenCalledTimes(1));
    expect(createVersion).toHaveBeenCalledWith({ taskType: "qa_rnd_review", newHours: 5, resubmitHours: 2.5, effectiveFrom: null });
  });
});

describe("Lịch sử cấu hình SLA (ADM-08)", () => {
  it("hiển thị trước / sau, người lưu, trạng thái", async () => {
    fetchList.mockResolvedValue(LIST);
    fetchHistory.mockResolvedValue({
      items: [
        { ...version(4, "qa_rnd_review", 6.5, 3, "2027-01-01T01:00:00.000Z"), state: "scheduled", previous: { newHours: 5, resubmitHours: 2 } },
        { ...version(1, "qa_rnd_review", 5, 2, "2026-12-01T01:00:00.000Z"), createdBy: "system:migration-057", state: "superseded", previous: null },
      ],
    });
    renderAt("/admin/sla/history");
    expect(await screen.findByText("Đã lên lịch")).toBeTruthy();
    // «Trước» của phiên bản 4 và «Sau» của phiên bản 1 cùng là 5 / 2 giờ.
    expect(screen.getAllByText("Mới 5,0 giờ, Re-submit 2,0 giờ")).toHaveLength(2);
    expect(screen.getByText("Mới 6,5 giờ, Re-submit 3,0 giờ")).toBeTruthy();
    expect(screen.getByText("Đã thay thế")).toBeTruthy();
    expect(screen.getByText("system:migration-057")).toBeTruthy();
  });
});

describe("parse helpers", () => {
  it("parseHoursInput", () => {
    expect(parseHoursInput("2,5")).toBe(2.5);
    expect(parseHoursInput("0.01")).toBe(0.01);
    expect(parseHoursInput("")).toBe(SLA_MESSAGES.durationRequired);
    expect(parseHoursInput("0")).toBe(SLA_MESSAGES.durationPositive);
    expect(parseHoursInput("-1")).toBe(SLA_MESSAGES.durationPositive);
    expect(parseHoursInput("1.234")).toBe(SLA_MESSAGES.durationFormat);
    expect(parseHoursInput("abc")).toBe(SLA_MESSAGES.durationFormat);
    expect(parseHoursInput("8761")).toBe(SLA_MESSAGES.durationMax);
  });

  it("parseEffectiveInput", () => {
    const now = new Date("2026-12-08T03:00:00.000Z");
    expect(parseEffectiveInput("", now)).toEqual({ error: SLA_MESSAGES.effectiveRequired });
    expect(parseEffectiveInput("2026-12-01T10:00", now)).toEqual({ error: SLA_MESSAGES.effectivePast });
    expect(parseEffectiveInput("2028-12-01T10:00", now)).toEqual({ error: SLA_MESSAGES.effectiveTooFar });
    expect(parseEffectiveInput("2026-12-20T10:00", now)).toBe(new Date("2026-12-20T10:00").toISOString());
  });
});
