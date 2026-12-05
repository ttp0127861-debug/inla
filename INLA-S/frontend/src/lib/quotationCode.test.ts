import { describe, expect, it } from "vitest";
import { isQuotationCode } from "./quotationCode";

describe("isQuotationCode", () => {
  it("accepts a new QUO code and surrounding spaces", () => {
    expect(isQuotationCode("QUO-261201-963-01")).toBe(true);
    expect(isQuotationCode("  QUO-261201-000-99  ")).toBe(true);
  });

  it("accepts a three-digit sequence 001–999", () => {
    expect(isQuotationCode("QUO-261205-123-001")).toBe(true);
    expect(isQuotationCode("QUO-261205-123-100")).toBe(true);
    expect(isQuotationCode("QUO-261205-123-999")).toBe(true);
    expect(isQuotationCode("QUO-261205-123-000")).toBe(false);
  });

  it("rejects a QUO code that is not YYMMDD-XXX-NN or NNN", () => {
    expect(isQuotationCode("QUO-261201-963-1")).toBe(false);
    expect(isQuotationCode("QUO-261201-63-01")).toBe(false);
    expect(isQuotationCode("QUO-261201-963-00")).toBe(false);
    expect(isQuotationCode("QUO-261201-963-1000")).toBe(false);
    expect(isQuotationCode("quo-261201-963-01")).toBe(false);
  });

  it("rejects every retired BG code", () => {
    expect(isQuotationCode("BG-261125039")).toBe(false);
    expect(isQuotationCode("BG-000001")).toBe(false);
    expect(isQuotationCode("BG-261130-114")).toBe(false);
    expect(isQuotationCode("BG-202601-001")).toBe(false);
  });

  it("rejects an empty or unrelated code", () => {
    expect(isQuotationCode("")).toBe(false);
    expect(isQuotationCode("   ")).toBe(false);
    expect(isQuotationCode("BG-1042")).toBe(false);
  });
});
