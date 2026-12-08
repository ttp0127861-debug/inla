import { describe, expect, it } from "vitest";
import {
  closingBody,
  closingFormErrors,
  closingLinesFromItems,
  initialClosingState,
  parseVndText,
  type ClosingLineState,
} from "./closingForm";

const items = [
  { lineNumber: 2, itemName: "Thùng 2", closingData: { unitPrice: null, executorRejected: true, executorRejectionReason: "Không đủ máy", won: null, actualUnitPrice: null, lostReason: null } },
  { lineNumber: 1, itemName: "Thùng 1", closingData: { unitPrice: 5200, executorRejected: false, executorRejectionReason: null, won: null, actualUnitPrice: null, lostReason: null } },
  { lineNumber: 3, itemName: "  ", closingData: null },
];

const won = (lineNumber: number, actualUnitPrice: string): ClosingLineState => ({ lineNumber, won: true, actualUnitPrice, lostReason: "" });
const lost = (lineNumber: number, lostReason: string): ClosingLineState => ({ lineNumber, won: false, actualUnitPrice: "", lostReason });

describe("QUO-13 form Sales chốt kết quả", () => {
  it("dòng theo thứ tự, lấy giá / từ chối của EXECUTOR; SKU từ chối không có ô chốt; mặc định won", () => {
    const lines = closingLinesFromItems(items);
    expect(lines.map((l) => [l.lineNumber, l.itemName, l.unitPrice, l.executorRejected])).toEqual([
      [1, "Thùng 1", 5200, false],
      [2, "Thùng 2", null, true],
      [3, "—", null, false],
    ]);
    expect(initialClosingState(lines)).toEqual([won(1, ""), won(3, "")]);
  });

  it("parseVndText: chấm ngăn nghìn, phẩy thập phân, trống → null, chữ → NaN", () => {
    expect(parseVndText("5.100")).toBe(5100);
    expect(parseVndText("1.500.000")).toBe(1500000);
    expect(parseVndText("5100,5")).toBe(5100.5);
    expect(parseVndText(" ")).toBeNull();
    expect(parseVndText("abc")).toBeNaN();
  });

  it("lỗi: won thiếu / ≤ 0 / chữ; lost thiếu lý do / quá 4000 ký tự; biên 4000 hợp lệ", () => {
    expect(
      closingFormErrors([won(1, ""), won(2, "0"), won(3, "-5"), won(4, "x"), lost(5, "  "), lost(6, "a".repeat(4001)), lost(7, "a".repeat(4000)), won(8, "1")]),
    ).toEqual([
      "Dòng 1 — Nhập giá bán thực tế",
      "Dòng 2 — Giá bán thực tế phải lớn hơn 0",
      "Dòng 3 — Giá bán thực tế phải lớn hơn 0",
      "Dòng 4 — Giá bán thực tế phải là số",
      "Dòng 5 — Nhập lý do lost",
      "Dòng 6 — Lý do lost tối đa 4000 ký tự",
    ]);
    expect(closingFormErrors([])).toEqual(["Báo giá không có SKU nào được EXECUTOR báo giá"]);
  });

  it("body: won gửi giá (số), lost gửi lý do đã cắt khoảng trắng", () => {
    expect(closingBody([won(1, "5.100"), lost(3, "  Khách chọn NCC khác \n")])).toEqual({
      lineItems: [
        { lineNumber: 1, won: true, actualUnitPrice: 5100 },
        { lineNumber: 3, won: false, lostReason: "Khách chọn NCC khác" },
      ],
    });
  });
});
