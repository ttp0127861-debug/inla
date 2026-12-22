import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { peekQuotationLineQa, primeQuotationLineQaCache } from "./quotationLineQaCache";
import { peekQuotationLineRnd, primeQuotationLineRndCache } from "./quotationLineRndCache";
import { clearQuotationLineSalesCache, fetchQuotationLineSalesCached, peekQuotationLineSales } from "./quotationLineSalesCache";
import { useFreshLineCaches } from "./useFreshLineCaches";

const getSales = vi.hoisted(() => vi.fn());
vi.mock("../api/quotations", () => ({ getQuotationLineItemSales: getSales }));

const CODE = "QUO-261201-963-001";

describe("cache chi tiết SKU", () => {
  it("mở màn xóa cache QA, R&D; rời màn xóa cache Sales", async () => {
    getSales.mockResolvedValue({ lineNumber: 1 });
    primeQuotationLineQaCache(CODE, 1, { lineNumber: 1 });
    primeQuotationLineRndCache(CODE, 1, { lineNumber: 1 });

    const { unmount } = renderHook(() => useFreshLineCaches(CODE));
    expect(peekQuotationLineQa(CODE, 1)).toBeUndefined();
    expect(peekQuotationLineRnd(CODE, 1)).toBeUndefined();

    await fetchQuotationLineSalesCached(CODE, 1);
    unmount();
    expect(peekQuotationLineSales(CODE, 1)).toBeUndefined();
  });

  it("GET đang chạy khi cache bị xóa không ghi lại dữ liệu cũ", async () => {
    let resolve!: (v: unknown) => void;
    getSales.mockReturnValue(new Promise((r) => (resolve = r)));
    const pending = fetchQuotationLineSalesCached(CODE, 1);
    clearQuotationLineSalesCache(CODE);
    resolve({ lineNumber: 1 });
    await pending;
    expect(peekQuotationLineSales(CODE, 1)).toBeUndefined();
  });
});
