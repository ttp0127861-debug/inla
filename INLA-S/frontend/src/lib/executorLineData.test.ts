import { describe, expect, it } from "vitest";
import {
  executorCompleteErrors,
  executorHeaderFromSaved,
  executorHeaderSignature,
  executorLineError,
  executorLineFromSaved,
  executorLineSignature,
  executorPriceError,
  executorPriceInput,
  executorSaveBody,
  executorSaveTypeErrors,
  setLineRejected,
  type ExecutorLineState,
} from "./executorLineData";

const line = (patch: Partial<ExecutorLineState> = {}): ExecutorLineState => ({
  lineNumber: 1,
  unitPrice: "",
  lineRemark: "",
  rejected: false,
  rejectionReason: "",
  ...patch,
});
const header = executorHeaderFromSaved({ vatRate: 10 });

describe("executorLineError (luật Hoàn thành, cùng câu backend)", () => {
  it.each([
    [line(), "Nhập đơn giá"],
    [line({ unitPrice: "0" }), "Đơn giá phải lớn hơn 0"],
    [line({ unitPrice: "-5" }), "Đơn giá phải lớn hơn 0"],
    [line({ unitPrice: "abc" }), "Đơn giá phải lớn hơn 0"],
    [line({ unitPrice: "12,5" }), null],
    [line({ rejected: true }), "Nhập lý do từ chối"],
    [line({ rejected: true, rejectionReason: "   " }), "Nhập lý do từ chối"],
    [line({ rejected: true, rejectionReason: "x".repeat(4001) }), "Lý do từ chối tối đa 4000 ký tự"],
    [line({ rejected: true, rejectionReason: "x", unitPrice: "10" }), "SKU đã từ chối không được có đơn giá"],
    [line({ rejected: true, rejectionReason: "Không làm được" }), null],
  ])("%o → %s", (input, expected) => {
    expect(executorLineError(input)).toBe(expected);
  });
});

describe("executorCompleteErrors", () => {
  it("VAT 0–100, rồi lỗi theo dòng", () => {
    const errors = executorCompleteErrors({ ...header, vatRate: "101" }, [
      line({ lineNumber: 1, unitPrice: "10" }),
      line({ lineNumber: 2 }),
    ]);
    expect(errors).toEqual(["Thuế VAT phải từ 0 đến 100", "Dòng 2 — Nhập đơn giá"]);
  });

  it("VAT 0 và 100 hợp lệ; VAT trống không hợp lệ", () => {
    expect(executorCompleteErrors({ ...header, vatRate: "0" }, [line({ unitPrice: "1" })])).toEqual([]);
    expect(executorCompleteErrors({ ...header, vatRate: "100" }, [line({ unitPrice: "1" })])).toEqual([]);
    expect(executorCompleteErrors({ ...header, vatRate: "" }, [line({ unitPrice: "1" })])).toEqual(["Thuế VAT phải từ 0 đến 100"]);
  });

  it("mọi SKU từ chối có lý do là hợp lệ", () => {
    expect(executorCompleteErrors(header, [line({ rejected: true, rejectionReason: "a" })])).toEqual([]);
  });
});

describe("setLineRejected", () => {
  it("từ chối bỏ đơn giá; bỏ từ chối xóa lý do", () => {
    const rejected = setLineRejected(line({ unitPrice: "10" }), true);
    expect(rejected).toMatchObject({ rejected: true, unitPrice: "" });
    expect(setLineRejected({ ...rejected, rejectionReason: "r" }, false)).toMatchObject({ rejected: false, rejectionReason: "" });
  });
});

describe("chữ ký dirty", () => {
  it("bản đã lưu và form chưa sửa có cùng chữ ký; sửa rồi sửa lại cũng vậy", () => {
    const saved = executorLineFromSaved(1, { unitPrice: 1200, lineRemark: null, rejected: false, rejectionReason: null });
    expect(executorLineSignature({ ...saved, unitPrice: "1200" })).toBe(executorLineSignature(saved));
    expect(executorLineSignature({ ...saved, unitPrice: "1201" })).not.toBe(executorLineSignature(saved));
    expect(executorLineSignature({ ...saved, unitPrice: "abc" })).not.toBe(executorLineSignature({ ...saved, unitPrice: "" }));
    expect(executorHeaderSignature({ ...header, paymentTerms: "  " })).toBe(executorHeaderSignature(header));
  });
});

describe("executorSaveBody", () => {
  it("dòng dirty gửi đủ field (rỗng → null), dòng khác includesExecutorDetail false", () => {
    const body = executorSaveBody({ ...header, paymentTerms: " Net 30 " }, [
      line({ lineNumber: 2, rejected: true, rejectionReason: " lý do " }),
      line({ lineNumber: 1, unitPrice: "1500", lineRemark: "" }),
    ], [2]);
    expect(body).toEqual({
      vatRate: 10,
      paymentTerms: "Net 30",
      deliveryTerms: null,
      consolidationNote: null,
      lineItems: [
        { lineNumber: 1, includesExecutorDetail: false },
        { lineNumber: 2, includesExecutorDetail: true, unitPrice: null, lineRemark: null, rejected: true, rejectionReason: "lý do" },
      ],
    });
  });

  it("Lưu chỉ chặn chữ trong ô số (server trả 400), không chặn luật", () => {
    expect(executorSaveTypeErrors(header, [line({ unitPrice: "0" }), line({ lineNumber: 2, unitPrice: "-1" })])).toEqual([]);
    expect(executorSaveTypeErrors({ ...header, vatRate: "x" }, [line({ unitPrice: "abc" })])).toEqual([
      "Thuế VAT phải là số",
      "Dòng 1 — Đơn giá phải là số",
    ]);
  });
});

describe("executorPriceInput — ô Price (VNĐ) chỉ nhận chữ số", () => {
  it("giữ nguyên chuỗi chỉ có chữ số, rỗng vẫn rỗng", () => {
    expect(executorPriceInput("")).toBe("");
    expect(executorPriceInput("5200")).toBe("5200");
    expect(executorPriceInput("0")).toBe("0");
  });

  it("bỏ chữ, «e» / «E», dấu +/-, chấm, phẩy, khoảng trắng (gõ hoặc dán)", () => {
    expect(executorPriceInput("e")).toBe("");
    expect(executorPriceInput("E")).toBe("");
    expect(executorPriceInput("abc")).toBe("");
    expect(executorPriceInput("1e5")).toBe("15");
    expect(executorPriceInput("1E+5")).toBe("15");
    expect(executorPriceInput("-5200")).toBe("5200");
    expect(executorPriceInput("1.500.000 VNĐ")).toBe("1500000");
    expect(executorPriceInput("5 200,5")).toBe("52005");
    expect(executorPriceInput(" ５２ ")).toBe("");
  });

  it("cắt ở 15 chữ số (dưới giới hạn 1e16 của backend)", () => {
    expect(executorPriceInput("1234567890123456789")).toBe("123456789012345");
  });
});

describe("executorPriceError (tô đỏ ô Price trên hàng SKU)", () => {
  it("thiếu giá / giá 0 → lỗi; giá > 0 → null", () => {
    expect(executorPriceError(line({ unitPrice: "" }))).toBe("Nhập đơn giá");
    expect(executorPriceError(line({ unitPrice: "0" }))).toBe("Đơn giá phải lớn hơn 0");
    expect(executorPriceError(line({ unitPrice: "5200" }))).toBeNull();
  });
  it("SKU đã từ chối → không tô đỏ ô giá", () => {
    expect(executorPriceError(line({ rejected: true, unitPrice: "" }))).toBeNull();
  });
});
