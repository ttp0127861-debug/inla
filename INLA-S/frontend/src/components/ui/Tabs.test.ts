import { describe, expect, it } from "vitest";
import { quoteTabs } from "./tabLinks";

describe("quoteTabs", () => {
  it("lists every tab for anyone who can open the quotation, without accounting or approval tabs", () => {
    expect(quoteTabs("QUO-260101-963-01").map((tab) => tab.label)).toEqual([
      "Yêu cầu Sales",
      "Kỹ thuật (QA - R&D)",
      "Tổng hợp",
      "File đính kèm",
      "Kết quả",
      "Lịch sử",
    ]);
  });
});
