import { describe, expect, it } from "vitest";
import { HttpRequestError } from "./http";
import { ReportsApiError, reportsErrorMessage } from "./reports";

describe("reportsErrorMessage", () => {
  it.each([
    [400, "VALIDATION_ERROR", "Invalid dateRange.", "Bộ lọc báo cáo không hợp lệ. Vui lòng kiểm tra lại khoảng thời gian."],
    [403, "FORBIDDEN", "Forbidden.", "Bạn không có quyền xem báo cáo này."],
    [500, "INTERNAL_ERROR", "Unexpected error.", "Máy chủ báo cáo gặp lỗi. Vui lòng thử lại sau."],
    [0, "NETWORK", "Không kết nối được máy chủ.", "Không kết nối được máy chủ báo cáo."],
    [418, "SOMETHING_ELSE", "Teapot.", "Không tải được báo cáo."],
  ])("maps %i %s to Vietnamese", (status, code, apiMessage, expected) => {
    expect(reportsErrorMessage(new ReportsApiError(status, code, apiMessage))).toBe(expected);
    expect(reportsErrorMessage(new HttpRequestError(status, code, apiMessage))).toBe(expected);
  });
});
