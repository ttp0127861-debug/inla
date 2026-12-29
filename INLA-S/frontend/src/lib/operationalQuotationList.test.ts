import { describe, expect, it } from "vitest";
import type { QuotationTableRow } from "../api/quotations";
import { mapQuotationTableRowToWorkRow } from "./operationalQuotationList";

describe("mapQuotationTableRowToWorkRow", () => {
  it("does not claim an SLA state: GET /quotations has no SLA data", () => {
    const row = mapQuotationTableRowToWorkRow({
      code: "QUO-261208-963-001",
      salesOwnerUsername: "sales@example.com",
      workflowStatus: "qa_rnd_review",
      currentCycleType: "new",
      customerName: "Khách",
    } as unknown as QuotationTableRow);
    expect(row.hasSla).toBe(false);
    expect(row.deadlineLabel).toBe("—");
  });
});
