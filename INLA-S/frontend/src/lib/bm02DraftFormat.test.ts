import { describe, expect, it } from "vitest";
import {
  bm02DraftFormatBlockedMessage,
  emptyBm02LineItemDraft,
  validateBm02DraftFormat,
  type Bm02LineItemDraft,
} from "./bm02LineItems";

function fieldsOf(patch: Partial<Bm02LineItemDraft>): string[] {
  const row = { ...emptyBm02LineItemDraft(1), ...patch };
  return validateBm02DraftFormat([row])[0]?.fields ?? [];
}

describe("validateBm02DraftFormat", () => {
  it("dòng mới trống không lỗi", () => {
    expect(validateBm02DraftFormat([emptyBm02LineItemDraft(1)])).toEqual([]);
  });

  it.each([
    ["quantity", "12abc"],
    ["quantity", "0"],
    ["productionVolume", "1.5"],
    ["layerCount", "x"],
    ["unitsPerBundle", "-1"],
    ["bundlesPerPallet", "0"],
    ["productWeightG", "10.5"],
    ["innerLengthMm", "0"],
    ["outerHeightMm", "abc"],
    ["printColorCount", "8"],
    ["printColorCount", "1.0"],
    ["itemName", "a".repeat(501)],
    ["fgCode", "a".repeat(101)],
    ["boxCategory", "a".repeat(201)],
    ["boxStyle", "a".repeat(201)],
    ["laminationTc", "a".repeat(501)],
    ["outerCoating", "a".repeat(501)],
    ["outerCoatingTc", "a".repeat(501)],
    ["deliveryLocation", "a".repeat(501)],
    ["burstWithDriverNote", "a".repeat(2001)],
    ["compressionStrengthNote", "a".repeat(2001)],
    ["salesLineNote", "a".repeat(4001)],
  ] as const)("%s = %s sai định dạng", (field, value) => {
    expect(fieldsOf({ [field]: value })).toEqual([field]);
  });

  it("TC chống thấm sai chỉ lỗi khi có chống thấm", () => {
    expect(fieldsOf({ moistureResistance: "Có", moistureResistanceTc: "abc" })).toEqual(["moistureResistanceTc"]);
    expect(fieldsOf({ moistureResistanceTc: "abc" })).toEqual([]);
  });

  it("kết cấu giấy mỗi lớp quá 500 ký tự", () => {
    expect(fieldsOf({ paperStructureNote: `ok\n${"a".repeat(501)}` })).toEqual(["paperStructureNote"]);
  });

  it("xung đột pallet và shrink", () => {
    expect(fieldsOf({ palletStackStrapped: true, palletStackUnstrapped: true })).toEqual([
      "palletStackStrapped",
      "palletStackUnstrapped",
    ]);
    expect(fieldsOf({ shrinkWrap: true, noShrinkWrap: true })).toEqual(["shrinkWrap", "noShrinkWrap"]);
  });

  it("giá trị hợp lệ qua", () => {
    expect(
      fieldsOf({ quantity: " 12 ", innerLengthMm: "10,5", outerWidthMm: "20", printColorCount: "7" }),
    ).toEqual([]);
  });

  it("dòng chưa nạp sales bỏ qua field sales rác", () => {
    expect(
      fieldsOf({ salesDetailLoaded: false, printColorCount: "99", unitsPerBundle: "zz", boxStyle: "a".repeat(999) }),
    ).toEqual([]);
    expect(fieldsOf({ salesDetailLoaded: false, quantity: "zz" })).toEqual(["quantity"]);
  });

  it("banner dòng lỗi đầu với nhãn", () => {
    const errors = validateBm02DraftFormat([{ ...emptyBm02LineItemDraft(3), quantity: "x", layerCount: "y" }]);
    expect(bm02DraftFormatBlockedMessage(errors)).toBe("SKU dòng 3: sai định dạng SL, Lớp.");
    expect(bm02DraftFormatBlockedMessage([])).toBe("Sửa dữ liệu sai định dạng trước khi lưu nháp.");
  });
});

describe("bm02DraftFormatBlockedMessage nhãn", () => {
  it("dùng nhãn tiếng Việt cho pallet/shrink", () => {
    const msg = bm02DraftFormatBlockedMessage([
      { lineNumber: 1, fields: ["palletStackStrapped", "shrinkWrap", "unitsPerBundle", "salesLineNote"] },
    ]);
    expect(msg).not.toMatch(/palletStack|shrinkWrap|unitsPerBundle|salesLineNote/);
  });
});
