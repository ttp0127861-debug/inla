import { describe, expect, it } from "vitest";
import type { QuotationDetailResponse, RndLineDataRow } from "../api/quotations";
import {
  buildRndLineState,
  buildRndSavedSignatures,
  emptyRndLinePayload,
  rndLineError,
  rndLinePayloadToApiRow,
  rndLineSignature,
  rndSaveBody,
  rndSavedLinePayload,
  validateRndLines,
  type RndLinePayload,
} from "./qaRndLineData";

function validRnd(overrides: Partial<RndLinePayload> = {}): RndLinePayload {
  return {
    ...emptyRndLinePayload(1),
    printingPlateCost: "0",
    dieCost: "1500000",
    productionPlan: "In flexo 2 màu",
    palletCartonsPerLayer: 12,
    palletLayers: 5,
    palletWrapRounds: 2,
    ...overrides,
  };
}

function withPlate(row: RndLinePayload, plateNo: number, patch: Partial<RndLinePayload["printPlates"][number]>) {
  return { ...row, printPlates: row.printPlates.map((p) => (p.plateNo === plateNo ? { ...p, ...patch } : p)) };
}

describe("chi phí R&D đọc theo tiền VNĐ (chấm ngăn nghìn, phẩy thập phân)", () => {
  it.each([
    ["1.500", 1500],
    ["1.500.000", 1500000],
    ["1500,5", 1500.5],
  ])("«%s» → %d", (text, value) => {
    const row = validRnd({ printingPlateCost: text, dieCost: text });
    expect(rndLineError(row)).toBeNull();
    expect(rndLinePayloadToApiRow(row)).toMatchObject({ printingPlateCost: value, dieCost: value });
  });

  it.each([1500.5, 1.125])("giá trị đã lưu %d mở lại và lưu không đổi", (value) => {
    const row = rndSavedLinePayload(1, { lineNumber: 1, printingPlateCost: value, dieCost: value });
    expect(rndLinePayloadToApiRow(row)).toMatchObject({ printingPlateCost: value, dieCost: value });
  });
});

describe("rndLineError (cùng luật backend rndLineRules.js)", () => {
  it("dòng đủ dữ liệu → không lỗi; chi phí 0 hợp lệ", () => {
    expect(rndLineError(validRnd())).toBeNull();
  });

  it.each([
    [{ printingPlateCost: "" }, "Dòng 1 — Nhập Chi phí bản in (số ≥ 0)"],
    [{ printingPlateCost: "-1" }, "Dòng 1 — Nhập Chi phí bản in (số ≥ 0)"],
    [{ printingPlateCost: "1a" }, "Dòng 1 — Nhập Chi phí bản in (số ≥ 0)"],
    [{ dieCost: "" }, "Dòng 1 — Nhập Chi phí khuôn bế (số ≥ 0)"],
    [{ productionPlan: "  " }, "Dòng 1 — Nhập Phương án sản xuất"],
    [{ palletCartonsPerLayer: null }, "Dòng 1 — Chọn số thùng/lớp pallet (10–16)"],
    [{ palletCartonsPerLayer: 9 }, "Dòng 1 — Chọn số thùng/lớp pallet (10–16)"],
    [{ palletLayers: 8 }, "Dòng 1 — Chọn số lớp pallet (4–7)"],
    [{ palletWrapRounds: 11 }, "Dòng 1 — Số vòng màng phim không hợp lệ (0–10)"],
  ] as Array<[Partial<RndLinePayload>, string]>)("%o → %s", (patch, message) => {
    expect(rndLineError(validRnd(patch))).toBe(message);
  });

  it("bảng in: Anilox chỉ chữ số ≤ 4 ký tự, Trame 50..100 bước 5", () => {
    expect(rndLineError(withPlate(validRnd(), 3, { anilox: "12a" }))).toBe(
      "Dòng 1 — Bảng in P3: Anilox chỉ gồm chữ số, tối đa 4 ký tự",
    );
    expect(rndLineError(withPlate(validRnd(), 2, { anilox: "12345" }))).toBe(
      "Dòng 1 — Bảng in P2: Anilox chỉ gồm chữ số, tối đa 4 ký tự",
    );
    expect(rndLineError(withPlate(validRnd(), 7, { trame: "52" }))).toBe("Dòng 1 — Bảng in P7: Trame phải là 50, 55, …, 100");
    expect(rndLineError(withPlate(withPlate(validRnd(), 1, { anilox: "0400", trame: "100" }), 2, { trame: "50" }))).toBeNull();
  });

  it("validateRndLines trả một lỗi mỗi dòng sai", () => {
    expect(validateRndLines([validRnd(), validRnd({ lineNumber: 2, productionPlan: "" })])).toEqual([
      "Dòng 2 — Nhập Phương án sản xuất",
    ]);
  });
});

describe("rndLinePayloadToApiRow / rndSaveBody (PUT /quotations/{code}/rnd)", () => {
  it("chi phí là số (dấu phẩy thập phân ok), rỗng → null; chữ rỗng → null; đủ 7 bảng in", () => {
    const row = rndLinePayloadToApiRow(
      withPlate(validRnd({ printingPlateCost: "", dieCost: "12,5", fluteKind: " B ", palletNotes: "" }), 1, {
        colorSystem: "Đỏ",
        trame: "60",
      }),
    );
    expect(row.printingPlateCost).toBeNull();
    expect(row.dieCost).toBe(12.5);
    expect(row.fluteKind).toBe("B");
    expect(row.palletNotes).toBeNull();
    expect(row.printPlates).toHaveLength(7);
    expect(row.printPlates?.[0]).toEqual({ plateNo: 1, colorSystem: "Đỏ", formulaComposition: null, quota: null, trame: "60", anilox: null });
  });

  it("gửi mọi dòng theo thứ tự; dòng dirty true kèm field, dòng khác chỉ lineNumber + false", () => {
    const body = rndSaveBody([validRnd({ lineNumber: 2 }), validRnd()], [2]);
    expect(body.lineItems.map((l) => [l.lineNumber, l.includesRndDetail])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(body.lineItems[0]).toEqual({ lineNumber: 1, includesRndDetail: false });
    expect(body.lineItems[1].productionPlan).toBe("In flexo 2 màu");
  });
});

describe("dữ liệu đã lưu và dirty", () => {
  const api: RndLineDataRow = {
    lineNumber: 1,
    printingPlateCost: 0,
    dieCost: 200,
    productionPlan: "PA",
    fluteKind: "C",
    printOtherNotes: "Khác",
    palletCartonsPerLayer: 10,
    palletLayers: 4,
    palletWrapRounds: 0,
    printPlates: [{ plateNo: 2, colorSystem: "Xanh", trame: "55" }],
  };

  it("đọc GET theo dòng: chi phí 0 giữ «0», bảng in theo plateNo, thiếu → rỗng", () => {
    const row = rndSavedLinePayload(1, api);
    expect(row.printingPlateCost).toBe("0");
    expect(row.dieCost).toBe("200");
    expect(row.fluteKind).toBe("C");
    expect(row.printOtherNotes).toBe("Khác");
    expect(row.printPlates[1]).toMatchObject({ plateNo: 2, colorSystem: "Xanh", trame: "55", anilox: "" });
    expect(row.printPlates[0].colorSystem).toBe("");
    expect(row.creasing).toBe("");
  });

  it("vừa đọc → không dirty; sửa → dirty; sửa về giá trị cũ → hết dirty", () => {
    const saved = rndLineSignature(rndSavedLinePayload(1, api));
    const edited = { ...rndSavedLinePayload(1, api), sheetSize: "1200x800" };
    expect(rndLineSignature(edited)).not.toBe(saved);
    expect(rndLineSignature({ ...edited, sheetSize: "" })).toBe(saved);
  });

  it("chữ ký đã lưu chỉ có cho dòng đã biết dữ liệu server (cache theo dòng)", () => {
    const detail = {
      quotation: { code: "Q" },
      lineItems: [{ lineNumber: 1 }, { lineNumber: 2 }],
      rndData: null,
    } as unknown as QuotationDetailResponse;
    const peek = (n: number) => (n === 1 ? api : undefined);
    expect(Object.keys(buildRndSavedSignatures(detail, peek))).toEqual(["1"]);
    const rows = buildRndLineState(detail, peek);
    expect(rows.map((r) => r.productionPlan)).toEqual(["PA", ""]);
  });
});
