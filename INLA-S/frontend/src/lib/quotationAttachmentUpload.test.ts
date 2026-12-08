import { describe, expect, it } from "vitest";
import type { QuotationAttachment } from "../api/quotations";
import {
  QUOTATION_ATTACHMENT_MAX_FILES_ERROR,
  quotationAttachmentMaxFiles,
  quotationAttachmentMaxFilesError,
  SALES_ATTACHMENT_NAME_INVALID_ERROR,
  draftAttachmentOps,
  hasPendingAttachments,
  lineAttachmentsBody,
  stageSalesAttachments,
  validateSalesAttachmentFile,
  type LineAttachmentsState,
} from "./quotationAttachmentUpload";

const MB = 1024 * 1024;

function fileOf(name: string, type: string, size = 100): File {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
}

function saved(fileName: string, storageKey = `quotations/Q1/1/sales/${fileName}`): QuotationAttachment {
  return { fileName, storageKey, mimeType: "image/png", fileSizeBytes: 50 } as QuotationAttachment;
}

function state(p: Partial<LineAttachmentsState> = {}): LineAttachmentsState {
  return { existing: [], staged: [], removedStorageKeys: [], ...p };
}

describe("validateSalesAttachmentFile", () => {
  it.each([
    ["a.jpg", "image/jpeg"],
    ["a.jpeg", "image/jpeg"],
    ["a.png", "image/png"],
    ["a.webp", "image/webp"],
    ["a.mp4", "video/mp4"],
    ["a.mov", "video/quicktime"],
    ["a.webm", "video/webm"],
    ["a.pdf", "application/pdf"],
    ["a.doc", "application/msword"],
    ["a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["a.xls", "application/vnd.ms-excel"],
    ["a.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ])("chấp nhận %s", (name, type) => {
    expect(validateSalesAttachmentFile({ type, size: 1 }, name)).toBeNull();
  });

  it("từ chối loại không hỗ trợ", () => {
    expect(validateSalesAttachmentFile({ type: "image/gif", size: 1 }, "a.gif")).toMatch(/không được hỗ trợ/);
  });

  it("mọi loại tối đa 50 MB", () => {
    expect(validateSalesAttachmentFile({ type: "image/png", size: 50 * MB }, "a.png")).toBeNull();
    expect(validateSalesAttachmentFile({ type: "application/pdf", size: 50 * MB }, "a.pdf")).toBeNull();
    expect(validateSalesAttachmentFile({ type: "image/png", size: 50 * MB + 1 }, "a.png")).toMatch(/50 MB/);
    expect(validateSalesAttachmentFile({ type: "video/mp4", size: 50 * MB + 1 }, "a.mp4")).toMatch(/50 MB/);
  });

  it("từ chối tệp 0 byte", () => {
    expect(validateSalesAttachmentFile({ type: "image/png", size: 0 }, "a.png")).toMatch(/rỗng/);
  });

  it("từ chối MIME không khớp đuôi", () => {
    expect(validateSalesAttachmentFile({ type: "image/png", size: 1 }, "a.pdf")).toMatch(/không khớp/);
  });
});

describe("stageSalesAttachments", () => {
  it("chuẩn hóa tên file", () => {
    const { attachments, errors } = stageSalesAttachments(state(), [fileOf("Ảnh mẫu 01.PNG", "image/png")]);
    expect(errors).toEqual([]);
    expect(attachments.staged[0]!.fileName).toBe("Ảnh-mẫu-01.png");
  });

  it("tên rỗng sau chuẩn hóa → lỗi", () => {
    const { attachments, errors } = stageSalesAttachments(state(), [fileOf("???", "image/png")]);
    expect(errors).toEqual([SALES_ATTACHMENT_NAME_INVALID_ERROR]);
    expect(attachments.staged).toHaveLength(0);
  });

  it("6 file → nhận 5 + lỗi giới hạn", () => {
    const files = Array.from({ length: 6 }, (_, i) => fileOf(`f${i}.png`, "image/png"));
    const { attachments, errors } = stageSalesAttachments(state(), files);
    expect(attachments.staged).toHaveLength(5);
    expect(errors).toEqual([QUOTATION_ATTACHMENT_MAX_FILES_ERROR]);
  });

  it("tệp 0 byte không được thêm", () => {
    const { attachments, errors } = stageSalesAttachments(state(), [fileOf("a.png", "image/png", 0)]);
    expect(attachments.staged).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });

  it("file sai loại không được thêm", () => {
    const { attachments, errors } = stageSalesAttachments(state(), [fileOf("a.png", "image/png", 51 * MB)]);
    expect(attachments.staged).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });

  it("trùng file chờ → thay thế", () => {
    const first = stageSalesAttachments(state(), [fileOf("a.png", "image/png", 1)]).attachments;
    const { attachments } = stageSalesAttachments(first, [fileOf("a.png", "image/png", 2)]);
    expect(attachments.staged).toHaveLength(1);
    expect(attachments.staged[0]!.size).toBe(2);
  });

  it("trùng file đã lưu → vẫn thêm và đánh dấu thay thế", () => {
    const { attachments } = stageSalesAttachments(state({ existing: [saved("a.png")] }), [fileOf("a.png", "image/png")]);
    expect(attachments.staged).toHaveLength(1);
    expect(attachments.staged[0]!.replacesSaved).toBe(true);
  });

  it("dòng đủ 5 file đã lưu: file trùng tên thay thế được, file tên mới bị chặn", () => {
    const existing = ["1", "2", "3", "4", "5"].map((n) => saved(`s${n}.png`));
    const same = stageSalesAttachments(state({ existing }), [fileOf("s1.png", "image/png")]);
    expect(same.errors).toEqual([]);
    expect(same.attachments.staged[0]!.replacesSaved).toBe(true);
    const other = stageSalesAttachments(state({ existing }), [fileOf("moi.png", "image/png")]);
    expect(other.attachments.staged).toHaveLength(0);
    expect(other.errors).toHaveLength(1);
  });

  it("file đã xóa không tính vào giới hạn", () => {
    const existing = ["1", "2", "3", "4", "5"].map((n) => saved(`s${n}.png`));
    const cur = state({ existing, removedStorageKeys: [existing[0]!.storageKey] });
    const { attachments, errors } = stageSalesAttachments(cur, [fileOf("n.png", "image/png")]);
    expect(errors).toEqual([]);
    expect(attachments.staged).toHaveLength(1);
  });
});

describe("lineAttachmentsBody", () => {
  it("existing − removed + staged, khử trùng (staged thắng)", () => {
    const a = saved("a.png");
    const b = saved("b.png");
    const staged = stageSalesAttachments(state({ existing: [a, b], removedStorageKeys: [b.storageKey] }), [
      fileOf("a.png", "image/png", 9),
    ]).attachments;
    expect(lineAttachmentsBody({ attachments: staged })).toEqual([{ fileName: "a.png", mimeType: "image/png", size: 9 }]);
  });

  it("existing null và không có staged → undefined", () => {
    expect(lineAttachmentsBody({ attachments: state({ existing: null }) })).toBeUndefined();
  });

  it("existing rỗng → mảng rỗng", () => {
    expect(lineAttachmentsBody({ attachments: state() })).toEqual([]);
  });
});

describe("draftAttachmentOps", () => {
  it("uploads đúng lineNumber/fileName và deletes đúng storageKey", () => {
    const a = saved("a.png");
    const staged = stageSalesAttachments(state({ existing: [a], removedStorageKeys: [a.storageKey] }), [
      fileOf("n.png", "image/png"),
    ]).attachments;
    const ops = draftAttachmentOps([{ lineNumber: 2, attachments: staged }], []);
    expect(ops.uploads).toMatchObject([{ lineNumber: 2, fileName: "n.png", contentType: "image/png" }]);
    expect(ops.deletes).toEqual([{ storageKey: a.storageKey }]);
  });

  it("dòng bị xóa có file → deletes", () => {
    const a = saved("a.png");
    const ops = draftAttachmentOps([], [{ lineNumber: 3, attachments: state({ existing: [a] }) }]);
    expect(ops.deletes).toEqual([{ storageKey: a.storageKey }]);
  });

  it("xóa rồi chọn lại cùng tên → không có delete", () => {
    const a = saved("a.png");
    const staged = stageSalesAttachments(state({ existing: [a], removedStorageKeys: [a.storageKey] }), [
      fileOf("a.png", "image/png"),
    ]).attachments;
    const ops = draftAttachmentOps([{ lineNumber: 1, attachments: staged }], []);
    expect(ops.uploads).toHaveLength(1);
    expect(ops.deletes).toEqual([]);
  });
});

describe("hasPendingAttachments", () => {
  it("false khi không có gì, true khi có staged/removed/dòng xóa có file", () => {
    expect(hasPendingAttachments([{ lineNumber: 1, attachments: state() }], [])).toBe(false);
    const staged = stageSalesAttachments(state(), [fileOf("a.png", "image/png")]).attachments;
    expect(hasPendingAttachments([{ lineNumber: 1, attachments: staged }], [])).toBe(true);
    expect(hasPendingAttachments([{ lineNumber: 1, attachments: state({ removedStorageKeys: ["k"] }) }], [])).toBe(true);
    expect(hasPendingAttachments([], [{ lineNumber: 1, attachments: state({ existing: [saved("a.png")] }) }])).toBe(true);
  });
});

describe("số tệp tối đa theo phân vùng (như backend maxFilesFor)", () => {
  it("R&D 10 tệp mỗi dòng, EXECUTOR 3, phân vùng khác 5", () => {
    expect(quotationAttachmentMaxFiles("rnd")).toBe(10);
    expect(quotationAttachmentMaxFiles("executor_consolidation")).toBe(3);
    expect(quotationAttachmentMaxFiles("sales")).toBe(5);
    expect(quotationAttachmentMaxFiles(null)).toBe(5);
    expect(quotationAttachmentMaxFilesError(10)).toBe("Chỉ được upload tối đa 10 files!");
    expect(quotationAttachmentMaxFilesError()).toBe(QUOTATION_ATTACHMENT_MAX_FILES_ERROR);
  });
});
