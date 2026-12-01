import { describe, expect, it } from "vitest";
import { isQuotationCode } from "./quotationCode";

describe("isQuotationCode", () => {
  it("accepts a new QUO code and surrounding spaces", () => {
    expect(isQuotationCode("QUO-261201-963-01")).toBe(true);
    expect(isQuotationCode("  QUO-261201-000-99  ")).toBe(true);
  });

  it("rejects a QUO code that is not YYMMDD-XXX-NN", () => {
    expect(isQuotationCode("QUO-261201-963-1")).toBe(false);
    expect(isQuotationCode("QUO-261201-63-01")).toBe(false);
    expect(isQuotationCode("QUO-261201-963-00")).toBe(false);
    expect(isQuotationCode("QUO-261201-963-100")).toBe(false);
    expect(isQuotationCode("quo-261201-963-01")).toBe(false);
  });

  it("accepts a legacy BG code of at least six digits", () => {
    expect(isQuotationCode("BG-261125039")).toBe(true);
  });

  it("rejects BG-YYMMDD-NNN", () => {
    expect(isQuotationCode("BG-261130-114")).toBe(false);
    expect(isQuotationCode("BG-202601-001")).toBe(false);
  });

  it("rejects an empty or unrelated code", () => {
    expect(isQuotationCode("")).toBe(false);
    expect(isQuotationCode("   ")).toBe(false);
    expect(isQuotationCode("BG-1042")).toBe(false);
  });
});
