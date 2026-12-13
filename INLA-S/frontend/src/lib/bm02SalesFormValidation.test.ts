import { describe, expect, it } from "vitest";
import { LAMINATION_NONE, MOISTURE_RESISTANCE_NONE } from "./bm02ProductionOptions";
import {
  bm02DraftSaveBlockedMessage,
  bm02HasDetailOnlyErrors,
  dimLengthGreaterThanWidth,
  emptyBm02LineItemDraft,
  firstInvalidBm02DetailField,
  firstInvalidBm02SummaryStep,
  fluteAfterLayerChange,
  invalidFieldsForBm02Row,
  lineItemsToInput,
  pruneBm02LineValidation,
  validateBm02LineItemDrafts,
  type Bm02LineItemDraft,
} from "./bm02LineItems";
import { validBm02Row } from "../test/bm02Fixtures";

function row(patch: Partial<Bm02LineItemDraft> = {}): Bm02LineItemDraft {
  return { ...validBm02Row(1), ...patch };
}

function fields(patch: Partial<Bm02LineItemDraft> = {}): string[] {
  return invalidFieldsForBm02Row(row(patch));
}

const EMPTY_LINE_FIELDS = [
  "itemName",
  "quantity",
  "productionVolume",
  "outerDimensions",
  "outerLengthMm",
  "outerWidthMm",
  "outerHeightMm",
  "boxStyle",
  "paperStructureNote",
  "productWeightG",
  "burstWithDriverNote",
  "compressionStrengthNote",
  "unitsPerBundle",
  "deliveryLocation",
] as const;

describe("sales form BM02 validation — current behavior", () => {
  it("accepts the fixture row and every single-digit color with an ink band", () => {
    expect(fields()).toEqual([]);
    expect(firstInvalidBm02SummaryStep(row())).toBeNull();
    expect(firstInvalidBm02DetailField(row())).toBeNull();
    expect(bm02HasDetailOnlyErrors(row())).toBe(false);
    for (const color of ["0", "1", "2", "3", "4", "5", "6", "7"]) {
      const patch = color === "0" ? { printColorCount: color, inkCoverageBand: "" as const } : { printColorCount: color, inkCoverageBand: "le_50" as const };
      expect(fields(patch)).toEqual([]);
    }
  });

  it("lists every missing field on a new empty line, and the banner uses those labels", () => {
    const draft = emptyBm02LineItemDraft(1);
    expect(invalidFieldsForBm02Row(draft)).toEqual([...EMPTY_LINE_FIELDS]);
    expect(firstInvalidBm02SummaryStep(draft)).toBe("itemName");
    expect(firstInvalidBm02DetailField(draft)).toBeNull();
    expect(bm02DraftSaveBlockedMessage(validateBm02LineItemDrafts([draft]))).toBe(
      "SKU dòng 1: thiếu/sai Tên SP, SL, Sản lượng, Phủ bì (≥2 chiều, D > R), Phủ bì D, Phủ bì R, Phủ bì C, Kiểu dáng thùng, Kết cấu giấy, Trọng lượng, Bục, Nén, unitsPerBundle, Địa điểm giao.",
    );
  });

  it.each([
    ["tên SP chỉ khoảng trắng", { itemName: "  " }, ["itemName"]],
    ["SL rỗng", { quantity: "" }, ["quantity"]],
    ["SL 0", { quantity: "0" }, ["quantity"]],
    ["SL âm", { quantity: "-3" }, ["quantity"]],
    ["SL chữ", { quantity: "abc" }, ["quantity"]],
    ["SL 1.9 được parseInt thành 1", { quantity: "1.9" }, []],
    ["SL 12abc được parseInt thành 12", { quantity: "12abc" }, []],
    ["SL có khoảng trắng", { quantity: "  2  " }, []],
    ["sản lượng 0", { productionVolume: "0" }, ["productionVolume"]],
    ["đơn vị sản lượng trống", { productionVolumeUnit: "" as const }, ["productionVolumeUnit"]],
    ["loại thùng khoảng trắng", { boxCategory: "  " }, ["boxCategory"]],
    ["kiểu dáng khoảng trắng", { boxStyle: "  " }, ["boxStyle"]],
    ["trọng lượng khoảng trắng", { productWeightG: "   " }, ["productWeightG"]],
    ["trọng lượng chữ", { productWeightG: "abc" }, ["productWeightG"]],
    ["bục 0 vẫn qua", { burstWithDriverNote: "0" }, []],
    ["nén khoảng trắng", { compressionStrengthNote: " " }, ["compressionStrengthNote"]],
    ["địa điểm giao khoảng trắng", { deliveryLocation: "  " }, ["deliveryLocation"]],
    ["số cái/bó 0", { unitsPerBundle: "0" }, ["unitsPerBundle"]],
    ["số cái/bó 1e2 thành 1", { unitsPerBundle: "1e2" }, []],
  ] as const)("%s", (_title, patch, expected) => {
    expect(fields(patch)).toEqual([...expected]);
  });

  it("phủ bì chỉ cần hai ô không rỗng và luôn nêu đủ bốn tên khi thiếu", () => {
    expect(fields({ outerLengthMm: "aa", outerWidthMm: "bb", outerHeightMm: "" })).toEqual([]);
    expect(fields({ outerLengthMm: "  ", outerWidthMm: "200", outerHeightMm: "" })).toEqual([
      "outerDimensions",
      "outerLengthMm",
      "outerWidthMm",
      "outerHeightMm",
    ]);
    expect(
      fields({
        innerLengthMm: "",
        innerWidthMm: "",
        innerHeightMm: "",
      }),
    ).toEqual([]);
  });

  it("sóng phải thuộc list của lớp, không phân hoa thường", () => {
    expect(fields({ fluteType: "b" })).toEqual([]);
    expect(fields({ fluteType: " BC " })).toEqual(["fluteType"]);
    expect(fields({ layerCount: "5", fluteType: "bt", paperStructureNote: "a\nb\nc\nd\ne" })).toEqual([]);
    expect(fields({ layerCount: "7", fluteType: "ABE", paperStructureNote: "a\nb\nc\nd\ne\nf\ng" })).toEqual([]);
    expect(fields({ layerCount: "5", fluteType: "B", paperStructureNote: "Kraft\nMedium\nLót" })).toEqual([
      "fluteType",
      "paperStructureNote",
    ]);
    expect(fluteAfterLayerChange("E", "4")).toBe("");
    expect(fields({ layerCount: "4", fluteType: "B" })).toEqual([
      "fluteType",
      "layerCount",
      "paperStructureNote",
    ]);
    expect(fields({ layerCount: " 3 " })).toEqual([]);
    for (const layerCount of ["1", "6", "8", "3.0", "03"]) {
      expect(fields({ layerCount })).toEqual(expect.arrayContaining(["layerCount", "fluteType", "paperStructureNote"]));
    }
  });

  it("kết cấu giấy đòi đủ N dòng có chữ và bỏ dòng thừa", () => {
    expect(fields({ layerCount: "2", fluteType: "T", paperStructureNote: "A\nB\nẩn" })).toEqual([]);
    expect(fields({ layerCount: "2", fluteType: "T", paperStructureNote: "A" })).toEqual(["paperStructureNote"]);
    expect(fields({ paperStructureNote: "A\n  \nC" })).toEqual(["paperStructureNote"]);
    expect(fields({ paperStructureNote: "A\nB\nC\n" })).toEqual([]);
  });

  it("màu, chống thấm, cán màng và lớp phủ ngoài theo điều kiện kèm TC", () => {
    expect(fields({ printColorCount: " 3 ", inkCoverageBand: "" })).toEqual(["inkCoverageBand"]);
    expect(fields({ printColorCount: "8" })).toEqual(["printColorCount", "inkCoverageBand"]);
    expect(fields({ printColorCount: "" })).toEqual(["printColorCount"]);
    expect(fields({ printColorCount: "07" })).toEqual(["printColorCount", "inkCoverageBand"]);
    expect(fields({ moistureResistance: MOISTURE_RESISTANCE_NONE, moistureResistanceTc: "" })).toEqual([]);
    expect(fields({ moistureResistance: "Chống thấm 2 mặt", moistureResistanceTc: "  " })).toEqual([
      "moistureResistanceTc",
    ]);
    expect(fields({ moistureResistance: "Chống thấm 2 mặt", moistureResistanceTc: "0" })).toEqual(["moistureResistanceTc"]);
    expect(fields({ moistureResistance: "  " })).toEqual(["moistureResistance", "moistureResistanceTc"]);
    expect(fields({ lamination: "  " })).toEqual(["lamination", "laminationTc"]);
    expect(fields({ outerCoating: "  ", outerCoatingTc: "" })).toEqual([]);
    expect(fields({ lamination: LAMINATION_NONE, laminationTc: "" })).toEqual([]);
    expect(fields({ lamination: "Cán màng 2 mặt", laminationTc: " " })).toEqual(["laminationTc"]);
    // Lớp phủ ngoài không bắt buộc: để trống (kèm TC trống) vẫn hợp lệ.
    expect(fields({ outerCoating: "", outerCoatingTc: "" })).toEqual([]);
    expect(fields({ outerCoating: "Phủ ngoài L2", outerCoatingTc: "" })).toEqual(["outerCoatingTc"]);
    expect(fields({ outerCoating: "Không phủ", outerCoatingTc: "—" })).toEqual([]);
  });

  it("số bó/pallet chỉ bắt khi buộc pallet", () => {
    expect(fields({ palletStackStrapped: false, bundlesPerPallet: "" })).toEqual([]);
    expect(fields({ palletStackStrapped: true, bundlesPerPallet: "" })).toEqual(["bundlesPerPallet"]);
    expect(fields({ palletStackStrapped: true, bundlesPerPallet: "0" })).toEqual(["bundlesPerPallet"]);
    expect(fields({ palletStackStrapped: true, bundlesPerPallet: "2" })).toEqual([]);
    expect(fields({ sapCode: "", salesLineNote: "" })).toEqual([]);
  });

  it("nhiều field lỗi cùng lúc giữ thứ tự if, và field detail đầu bị giấu khi summary còn lỗi", () => {
    const patch = { quantity: "0", productionVolume: "", outerCoatingTc: "" };
    expect(fields(patch)).toEqual(["quantity", "productionVolume", "outerCoatingTc"]);
    expect(firstInvalidBm02SummaryStep(row(patch))).toBe("quantity");
    expect(firstInvalidBm02DetailField(row(patch))).toBeNull();
    expect(bm02HasDetailOnlyErrors(row(patch))).toBe(false);

    const detailOnly = row({ boxStyle: " ", paperStructureNote: "chỉ một lớp" });
    expect(firstInvalidBm02SummaryStep(detailOnly)).toBeNull();
    expect(firstInvalidBm02DetailField(detailOnly)).toBe("boxStyle");
    expect(bm02HasDetailOnlyErrors(detailOnly)).toBe(true);
    expect(firstInvalidBm02DetailField(row({ paperStructureNote: "chỉ một lớp" }))).toBe("paperStructureNote");
    expect(firstInvalidBm02DetailField(row({ burstWithDriverNote: "" }))).toBe("burstWithDriverNote");
    expect(firstInvalidBm02SummaryStep(row({ productionVolume: "5", productionVolumeUnit: "" }))).toBe(
      "productionVolumeUnit",
    );
    expect(firstInvalidBm02SummaryStep(row({ outerLengthMm: "1", outerWidthMm: "", outerHeightMm: "" }))).toBe(
      "outerDimensions",
    );
  });

  it("validateBm02LineItemDrafts chỉ giữ dòng lỗi và banner chỉ đọc dòng đầu", () => {
    const errors = validateBm02LineItemDrafts([
      row({ lineNumber: 4, quantity: "0" }),
      validBm02Row(2),
      row({ lineNumber: 9, deliveryLocation: "" }),
    ]);
    expect(errors.map((entry) => entry.lineNumber)).toEqual([4, 9]);
    expect(bm02DraftSaveBlockedMessage(errors)).toBe("SKU dòng 4: thiếu/sai SL.");
    expect(bm02DraftSaveBlockedMessage([])).toBe("Sửa lỗi BM02 trước khi lưu nháp.");
    expect(bm02DraftSaveBlockedMessage([{ lineNumber: 3, fields: ["unitsPerBundle"] }])).toBe(
      "SKU dòng 3: thiếu/sai unitsPerBundle.",
    );
  });

  it("prune bỏ field đã hết lỗi, và giữ nguyên mảng khi số field không đổi", () => {
    const stored = [{ lineNumber: 1, fields: ["itemName", "quantity"] }];
    const droppedName = pruneBm02LineValidation(stored, 1, row({ itemName: "Thùng", quantity: "" }));
    expect(droppedName).toEqual([{ lineNumber: 1, fields: ["quantity"] }]);

    const cleared = pruneBm02LineValidation(stored, 1, row());
    expect(cleared).toEqual([]);

    const untouched = pruneBm02LineValidation(stored, 8, row({ quantity: "" }));
    expect(untouched).toBe(stored);

    const stillBoth = [{ lineNumber: 1, fields: ["quantity", "productionVolume"] }];
    const sameLength = pruneBm02LineValidation(stillBoth, 1, row({ quantity: "0", productionVolume: "" }));
    expect(sameLength).toBe(stillBoth);

    const droppedLine = [{ lineNumber: 1, fields: ["quantity"] }];
    expect(pruneBm02LineValidation(droppedLine, 1, row({ productionVolume: "" }))).toEqual([]);
  });

  it("body lưu bỏ TC lớp phủ ngoài và không gửi số khi chữ không có chữ số", () => {
    const saved = lineItemsToInput([
      row({
        productWeightG: "khoảng 120 g",
        moistureResistance: "Chống thấm 2 mặt",
        moistureResistanceTc: "không số",
        palletStackStrapped: true,
        bundlesPerPallet: "4",
        shrinkWrap: false,
      }),
    ])[0]!;
    expect(saved.paperStructureNote).toBe("Kraft\nMedium\nLót");
    expect(saved.layerCount).toBe(3);
    expect(saved.quantity).toBe(1000);
    expect(saved.productWeightG).toBe(120);
    expect(saved.outerCoating).toBe("Không phủ");
    expect(saved).not.toHaveProperty("outerCoatingTc");
    expect(saved).not.toHaveProperty("palletColumnStrap");
    expect(saved.moistureResistanceTc).toBeUndefined();
    expect(saved.palletStackStrapped).toBe(true);
    expect(saved.bundlesPerPallet).toBe(4);
    expect(saved.shrinkWrap).toBeUndefined();
    expect(saved.lineNumber).toBe(1);

    const textDims = lineItemsToInput([
      row({
        innerLengthMm: "",
        innerWidthMm: "",
        innerHeightMm: "",
        outerLengthMm: "aa",
        outerWidthMm: "bb",
        outerHeightMm: "",
      }),
    ])[0]!;
    expect(invalidFieldsForBm02Row(row({
      innerLengthMm: "",
      innerWidthMm: "",
      innerHeightMm: "",
      outerLengthMm: "aa",
      outerWidthMm: "bb",
      outerHeightMm: "",
    }))).toEqual([]);
    expect(textDims.lengthMm).toBeNull();
    expect(textDims.outerLengthMm).toBeUndefined();
  });
});

// Ràng buộc chiều dài > chiều rộng (nghiêm ngặt) cho phủ bì và lọt lòng. BE khóa cùng rule ở
// backend/quotation/test/ss-e-submit-validation.test.js (SS-E outer-length-*, inner-length-*).
describe("sales form BM02 validation — chiều dài phải lớn hơn chiều rộng", () => {
  it("dimLengthGreaterThanWidth: chỉ sai khi cả hai là số > 0 và D ≤ R", () => {
    expect(dimLengthGreaterThanWidth("300", "200")).toBe(true);
    expect(dimLengthGreaterThanWidth("201", "200")).toBe(true);
    expect(dimLengthGreaterThanWidth("200", "200")).toBe(false);
    expect(dimLengthGreaterThanWidth("100", "200")).toBe(false);
    expect(dimLengthGreaterThanWidth("", "200")).toBe(true);
    expect(dimLengthGreaterThanWidth("100", " ")).toBe(true);
    expect(dimLengthGreaterThanWidth("abc", "200")).toBe(true);
  });

  it("phủ bì D = R hoặc D < R: lỗi, nêu D và R (không nêu C), summary dừng ở phủ bì", () => {
    for (const patch of [
      { outerLengthMm: "200", outerWidthMm: "200" },
      { outerLengthMm: "150", outerWidthMm: "200" },
    ]) {
      expect(fields(patch)).toEqual(["outerDimensions", "outerLengthMm", "outerWidthMm"]);
      expect(firstInvalidBm02SummaryStep(row(patch))).toBe("outerDimensions");
    }
    expect(fields({ outerLengthMm: "201", outerWidthMm: "200" })).toEqual([]);
  });

  it("phủ bì chỉ có D và C (thiếu R) hoặc R và C (thiếu D): không có cặp D/R để so, hợp lệ", () => {
    expect(fields({ outerWidthMm: "" })).toEqual([]);
    expect(fields({ outerLengthMm: "" })).toEqual([]);
  });

  it("lọt lòng D = R hoặc D < R: lỗi; lọt lòng thiếu D hoặc R thì không lỗi", () => {
    for (const patch of [
      { innerLengthMm: "100", innerWidthMm: "100" },
      { innerLengthMm: "80", innerWidthMm: "100" },
    ]) {
      expect(fields(patch)).toEqual(["innerDimensions", "innerLengthMm", "innerWidthMm"]);
      expect(firstInvalidBm02SummaryStep(row(patch))).toBe("innerDimensions");
    }
    expect(fields({ innerLengthMm: "101", innerWidthMm: "100" })).toEqual([]);
    expect(fields({ innerLengthMm: "", innerWidthMm: "100" })).toEqual([]);
    expect(fields({ innerLengthMm: "100", innerWidthMm: "" })).toEqual([]);
    expect(fields({ innerLengthMm: "", innerWidthMm: "", innerHeightMm: "" })).toEqual([]);
  });

  it("sai cả phủ bì lẫn lọt lòng: nêu cả hai nhóm; banner dùng nhãn có «D > R»", () => {
    const patch = { outerLengthMm: "100", outerWidthMm: "200", innerLengthMm: "10", innerWidthMm: "20" };
    expect(fields(patch)).toEqual(
      expect.arrayContaining(["outerDimensions", "outerLengthMm", "outerWidthMm", "innerDimensions", "innerLengthMm", "innerWidthMm"]),
    );
    expect(bm02DraftSaveBlockedMessage(validateBm02LineItemDrafts([row(patch)]))).toContain("Phủ bì (≥2 chiều, D > R)");
  });

  it("Lớp phủ ngoài không bắt buộc; có phủ ngoài thì TC vẫn bắt buộc", () => {
    expect(fields({ outerCoating: "", outerCoatingTc: "" })).toEqual([]);
    expect(firstInvalidBm02DetailField(row({ outerCoating: "", outerCoatingTc: "" }))).toBeNull();
    expect(fields({ outerCoating: "UV", outerCoatingTc: "" })).toEqual(["outerCoatingTc"]);
  });
});
