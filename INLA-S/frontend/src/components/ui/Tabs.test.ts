import { describe, expect, it } from "vitest";
import { quoteTabs } from "./Tabs";

function labels(groups: string[]): string[] {
  return quoteTabs("BG-202601-001", groups).map((tab) => tab.label);
}

describe("quoteTabs", () => {
  const viewLabels = ["Yêu cầu Sales", "Tệp đính kèm", "Lịch sử"];

  it("shows view tabs for SALES and hides edit tabs of other roles", () => {
    expect(labels(["SALES"])).toEqual(viewLabels);
  });

  it("adds the QA tab for QA and R&D", () => {
    expect(labels(["QA"])).toEqual(["Yêu cầu Sales", "Kỹ thuật (QA - R&D)", "Tệp đính kèm", "Lịch sử"]);
    expect(labels(["R&D"])).toEqual(["Yêu cầu Sales", "Kỹ thuật (QA - R&D)", "Tệp đính kèm", "Lịch sử"]);
  });

  it("adds Tổng hợp for EXECUTOR and Phê duyệt for DIRECTOR", () => {
    expect(labels(["EXECUTOR"])).toEqual(["Yêu cầu Sales", "Tổng hợp", "Tệp đính kèm", "Lịch sử"]);
    expect(labels(["DIRECTOR"])).toEqual(["Yêu cầu Sales", "Phê duyệt", "Tệp đính kèm", "Lịch sử"]);
  });

  it("hides the Kế toán tab for ACCOUNTING and for every other group", () => {
    for (const groups of [["ACCOUNTING"], ["SALES"], ["QA"], ["ADMIN"], ["DIRECTOR"], ["EXECUTOR"]]) {
      expect(labels(groups)).not.toContain("Kế toán");
    }
  });

  it("unions tabs when the user has more than one group", () => {
    expect(labels(["QA", "EXECUTOR"])).toEqual([
      "Yêu cầu Sales",
      "Kỹ thuật (QA - R&D)",
      "Tổng hợp",
      "Tệp đính kèm",
      "Lịch sử",
    ]);
  });

  it("returns no quotation tabs when the user has no group", () => {
    expect(labels([])).toEqual([]);
  });
});
