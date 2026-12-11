import { describe, expect, it } from "vitest";
import type { LineItem, QaLineDataRow } from "../api/quotations";
import type { QuotationDetailResponse } from "../api/quotations";
import {
  buildQaFormLineState,
  buildQaLineState,
  composeQaLinePayload,
  emptyRunPaperStructure,
  qaLineError,
  qaLinePayloadToApiRow,
  qaLineSignature,
  qaPaperStructureSummary,
  qaSaveBody,
  qaSavedLinePayload,
  validateQaLines,
  type QaLinePayload,
} from "./qaRndLineData";
import { salesReferenceForPaperStructures, salesReferenceForQaField } from "./qaSalesFieldReference";

function structure(layers: number, type = "K", weight = "150") {
  const set = emptyRunPaperStructure();
  for (let i = 0; i < layers; i++) {
    set.paperTypes[i] = `${type}${i + 1}`;
    set.basisWeights[i] = weight;
  }
  return set;
}

function validRow(overrides: Partial<QaLinePayload> = {}): QaLinePayload {
  return {
    lineNumber: 1,
    layerCount: 3,
    runBurstStandard: "8",
    runCompressionStandard: "350",
    runWeightLimitStandard: "",
    runEdgeCrushStandard: "",
    runSlipAngleStandard: "",
    runMoistureResistance: "Chống thấm 2 mặt",
    runMoistureResistanceTc: "140",
    runQaNote: "",
    runPaperStructures: [structure(3)],
    ...overrides,
  };
}

const line = (overrides: Partial<LineItem> = {}): LineItem =>
  ({ lineNumber: 1, layerCount: 3, ...overrides }) as LineItem;

describe("validateQaLines (cùng luật backend qaLineRules.js)", () => {
  it("dòng đủ dữ liệu → không lỗi", () => {
    expect(validateQaLines([validRow()])).toEqual([]);
  });

  it.each([
    ["thiếu Bục", { runBurstStandard: " " }, "Dòng 1 — Nhập Bục"],
    ["thiếu Nén", { runCompressionStandard: "" }, "Dòng 1 — Nhập Nén"],
    ["thiếu Chống thấm", { runMoistureResistance: "" }, "Dòng 1 — Chọn Chống thấm"],
    ["Chống thấm lạ", { runMoistureResistance: "Chống thấm 3 mặt" }, "Dòng 1 — Chống thấm không hợp lệ"],
    ["có chống thấm, thiếu TC", { runMoistureResistanceTc: "" }, "Dòng 1 — Nhập TC chống thấm (lớn hơn 0)"],
    ["TC = 0", { runMoistureResistanceTc: "0" }, "Dòng 1 — Nhập TC chống thấm (lớn hơn 0)"],
    [
      "Không chống thấm nhưng có TC",
      { runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: "5" },
      "Dòng 1 — TC chống thấm phải để trống khi Không chống thấm",
    ],
    ["0 kết cấu", { runPaperStructures: [] }, "Dòng 1 — Nhập ít nhất 1 kết cấu giấy"],
    [
      "6 kết cấu",
      { runPaperStructures: Array.from({ length: 6 }, () => structure(3)) },
      "Dòng 1 — Tối đa 5 kết cấu giấy",
    ],
    [
      "kết cấu 2 thiếu loại giấy lớp 3",
      { runPaperStructures: [structure(3), structure(2)] },
      "Dòng 1 — Kết cấu giấy 2, lớp 3: nhập loại giấy",
    ],
    ["chưa có số lớp hợp lệ", { layerCount: null }, "Dòng 1 — Số lớp của dòng Sales phải là 2, 3, 5 hoặc 7 trước khi QA lưu."],
  ])("%s", (_name, overrides, message) => {
    expect(qaLineError(validRow(overrides as Partial<QaLinePayload>))).toBe(message);
  });

  it("định lượng thiếu ở lớp N", () => {
    const set = structure(3);
    set.basisWeights[2] = " ";
    expect(qaLineError(validRow({ runPaperStructures: [set] }))).toBe("Dòng 1 — Kết cấu giấy 1, lớp 3: nhập định lượng");
  });

  it("Không chống thấm + TC trống → hợp lệ; 5 kết cấu là tối đa hợp lệ", () => {
    expect(
      qaLineError(
        validRow({
          runMoistureResistance: "Không chống thấm",
          runMoistureResistanceTc: "",
          runPaperStructures: Array.from({ length: 5 }, () => structure(3)),
        }),
      ),
    ).toBeNull();
  });
});

describe("qaSaveBody (PUT /quotations/{code}/qa)", () => {
  it("gửi mọi dòng theo thứ tự; dòng dirty true kèm field, dòng khác chỉ lineNumber + false", () => {
    const rows = [validRow({ lineNumber: 3 }), validRow({ lineNumber: 1, runBurstStandard: "9" }), validRow({ lineNumber: 2 })];
    const body = qaSaveBody(rows, [1]);
    expect(body.lineItems.map((l) => [l.lineNumber, l.includesQaDetail])).toEqual([
      [1, true],
      [2, false],
      [3, false],
    ]);
    expect(body.lineItems[0]).toEqual({ ...qaLinePayloadToApiRow(rows[1]), includesQaDetail: true });
    expect(body.lineItems[1]).toEqual({ lineNumber: 2, includesQaDetail: false });
    expect(body).not.toHaveProperty("qaLineData");
  });

  it("không có dòng dirty → mọi dòng false", () => {
    const body = qaSaveBody([validRow({ lineNumber: 1 })], []);
    expect(body.lineItems).toEqual([{ lineNumber: 1, includesQaDetail: false }]);
  });
});

describe("qaLinePayloadToApiRow", () => {
  it("chỉ gửi lớp 1..N; TC là số; field đã xóa không còn trong payload", () => {
    const set = structure(7);
    const api = qaLinePayloadToApiRow(validRow({ layerCount: 5, runPaperStructures: [set] }));
    expect(api.runPaperStructures?.[0].paperTypes).toEqual(["K1", "K2", "K3", "K4", "K5"]);
    expect(api.runPaperStructures?.[0].basisWeights).toHaveLength(5);
    expect(api.runMoistureResistanceTc).toBe(140);
    expect(api).not.toHaveProperty("layerCount");
    for (const removed of ["qualityAssessmentResult", "burstStandard", "kcgQaSxProposal1", "runFacePaperType", "qaNote"]) {
      expect(api).not.toHaveProperty(removed);
    }
  });

  it("Không chống thấm → TC null", () => {
    const api = qaLinePayloadToApiRow(validRow({ runMoistureResistance: "Không chống thấm", runMoistureResistanceTc: "9" }));
    expect(api.runMoistureResistanceTc).toBeNull();
  });
});

describe("prefill và dirty", () => {
  const sales: Partial<LineItem> = {
    burstWithDriverNote: "8 kgf",
    compressionStrengthNote: "350",
    productWeightG: 420,
    paperStructureNote: "K/M/K",
    moistureResistance: "Chống thấm mặt ngoài",
    moistureResistanceTc: 120,
  };

  it("dòng chưa có dữ liệu QA: prefill Bục, Nén, Trọng lượng, Chống thấm + TC; Ghi chú QA để trống dù Sales có kết cấu giấy", () => {
    const row = composeQaLinePayload(line(sales), undefined);
    expect(row).toMatchObject({
      runBurstStandard: "8 kgf",
      runCompressionStandard: "350",
      runWeightLimitStandard: "420",
      runQaNote: "",
      runMoistureResistance: "Chống thấm mặt ngoài",
      runMoistureResistanceTc: "120",
      runSlipAngleStandard: "",
      layerCount: 3,
    });
    expect(row.runPaperStructures).toHaveLength(1);
  });

  it("prefill khác bản đã lưu → dirty; sửa về bản đã lưu → hết dirty", () => {
    const saved = qaLineSignature(qaSavedLinePayload(line(sales), undefined));
    const form = composeQaLinePayload(line(sales), undefined);
    expect(qaLineSignature(form)).not.toBe(saved);
    const reverted = qaSavedLinePayload(line(sales), undefined);
    expect(qaLineSignature(reverted)).toBe(saved);
  });

  it("dòng đã lưu: không prefill lại ô cố ý để trống, nên vừa lưu xong không dirty", () => {
    const api: QaLineDataRow = {
      lineNumber: 1,
      runBurstStandard: "9",
      runCompressionStandard: "300",
      runQaNote: null,
      runMoistureResistance: "Không chống thấm",
      runMoistureResistanceTc: null,
      runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["1", "2", "3"] }],
    };
    const form = composeQaLinePayload(line(sales), api);
    expect(form.runQaNote).toBe("");
    expect(qaLineSignature(form)).toBe(qaLineSignature(qaSavedLinePayload(line(sales), api)));
  });

  it("dữ liệu cũ còn key đã xóa và thiếu key mới: bỏ qua key cũ, ô mới rỗng", () => {
    const old = { lineNumber: 1, qualityAssessmentResult: "Đạt", burstStandard: "x", runBurstStandard: "7" } as QaLineDataRow;
    const row = qaSavedLinePayload(line(), old);
    expect(row.runBurstStandard).toBe("7");
    expect(row.runMoistureResistance).toBe("");
    expect(row).not.toHaveProperty("qualityAssessmentResult");
  });
});

describe("ⓘ tham chiếu Sales", () => {
  it("Chống thấm và TC dùng chung: «Chống thấm 2 mặt — 140»", () => {
    expect(
      salesReferenceForQaField("runMoistureResistance", { lineNumber: 1, attachments: [], moistureResistance: "Chống thấm 2 mặt", moistureResistanceTc: 140 }, null),
    ).toBe("Chống thấm 2 mặt — 140");
  });

  it("Kết cấu giấy: paperStructure1..N kèm nhãn lớp", () => {
    expect(
      salesReferenceForPaperStructures(
        { lineNumber: 1, attachments: [], paperStructure1: "Kraft 150", paperStructure2: "Sóng B", paperStructure3: "Test 135", paperStructure4: "x" },
        3,
      ),
    ).toBe("Lớp 1: Kraft 150 · Lớp 2: Sóng B · Lớp 3: Test 135");
  });

  it("tóm tắt kết cấu cho biên bản PTDSP", () => {
    expect(qaPaperStructureSummary(structure(2), 2)).toBe("Lớp 1: K1 150 · Lớp 2: K2 150");
  });
});

describe("TC chống thấm đọc số như Sales BM02 (strictDecimal)", () => {
  it.each([["1a"], ["1.2.3"], ["-5"], ["1e3"], [" "]])("«%s» → lỗi TC", (tc) => {
    expect(qaLineError(validRow({ runMoistureResistanceTc: tc }))).toBe("Dòng 1 — Nhập TC chống thấm (lớn hơn 0)");
  });

  it("dấu phẩy thập phân hợp lệ và gửi dạng số", () => {
    const row = validRow({ runMoistureResistanceTc: "1,5" });
    expect(qaLineError(row)).toBeNull();
    expect(qaLinePayloadToApiRow(row).runMoistureResistanceTc).toBe(1.5);
  });
});

describe("buildQaFormLineState (form sửa QA: không prefill khi chưa biết/đã có dữ liệu QA)", () => {
  const detail = {
    quotation: { code: "Q" },
    lineItems: [{ lineNumber: 1, layerCount: 3, burstWithDriverNote: "Sales bục", compressionStrengthNote: "Sales nén" }],
    tasks: [],
  } as unknown as QuotationDetailResponse;

  it("chưa có dữ liệu server của dòng (chưa GET): để trống, không lấy Sales", () => {
    const [row] = buildQaFormLineState(detail);
    expect(row.runBurstStandard).toBe("");
    expect(row.runCompressionStandard).toBe("");
  });

  it("đã có dữ liệu QA: hiện đúng dữ liệu QA, không đè bằng Sales", () => {
    const api = { lineNumber: 1, runBurstStandard: "QA bục", runCompressionStandard: null } as QaLineDataRow;
    const [row] = buildQaFormLineState(detail, () => api);
    expect(row.runBurstStandard).toBe("QA bục");
    expect(row.runCompressionStandard).toBe("");
  });

  it("server trả dòng QA rỗng (chưa từng lưu): prefill từ Sales", () => {
    const api = { lineNumber: 1 } as QaLineDataRow;
    const [row] = buildQaFormLineState(detail, () => api);
    expect(row.runBurstStandard).toBe("Sales bục");
  });
});

describe("buildQaLineState (nguồn của biên bản PTDSP)", () => {
  it("đọc field QA mới từ qaData, không lấy giá trị Sales khi dòng đã có QA", () => {
    const detail = {
      quotation: { code: "Q" },
      lineItems: [{ lineNumber: 1, layerCount: 3, compressionStrengthNote: "Sales nén", productWeightG: 999 }],
      tasks: [],
      qaData: {
        qaLineData: [
          {
            lineNumber: 1,
            runBurstStandard: "8",
            runCompressionStandard: "350",
            runWeightLimitStandard: "420",
            runEdgeCrushStandard: "6.5",
            runSlipAngleStandard: "30",
            runMoistureResistance: "Chống thấm 2 mặt",
            runMoistureResistanceTc: 140,
            runQaNote: "ghi chú QA",
            runPaperStructures: [{ paperTypes: ["K", "M", "K"], basisWeights: ["150", "115", "135"] }],
          },
        ],
      },
    } as unknown as QuotationDetailResponse;
    const [row] = buildQaLineState(detail);
    expect(row).toMatchObject({
      runCompressionStandard: "350",
      runWeightLimitStandard: "420",
      runEdgeCrushStandard: "6.5",
      runSlipAngleStandard: "30",
      runMoistureResistanceTc: "140",
      runQaNote: "ghi chú QA",
    });
    expect(row.runPaperStructures[0].paperTypes.slice(0, 3)).toEqual(["K", "M", "K"]);
  });
});
