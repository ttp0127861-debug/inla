import { describe, expect, it } from "vitest";
import { quoteTabs } from "./tabLinks";

describe("quoteTabs", () => {
  it("lists every tab for anyone who can open the quotation, without an accounting tab", () => {
    expect(quoteTabs("QUO-260101-963-01").map((tab) => tab.label)).toEqual([
      "Yêu cầu Sales",
      "Kỹ thuật (QA - R&D)",
      "Tổng hợp",
      "Phê duyệt",
      "Lịch sử",
    ]);
  });
});
