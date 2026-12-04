import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuotationAttachment } from "../api/quotations";

const { getQuotationLineItemSales } = vi.hoisted(() => ({ getQuotationLineItemSales: vi.fn() }));

vi.mock("../api/quotations", () => ({ getQuotationLineItemSales }));

import {
  clearQuotationLineSalesCache,
  fetchQuotationLineSalesCached,
  patchQuotationLineSalesAttachments,
} from "./quotationLineSalesCache";

const file = { id: "f1", fileName: "a.pdf", storageKey: "k" } as unknown as QuotationAttachment;

describe("patchQuotationLineSalesAttachments", () => {
  beforeEach(() => {
    clearQuotationLineSalesCache();
    getQuotationLineItemSales.mockReset();
  });

  it("ghi đè attachments của entry đã cache, lần fetch sau không GET lại", async () => {
    getQuotationLineItemSales.mockResolvedValue({ lineNumber: 1, attachments: [file] });
    await fetchQuotationLineSalesCached("QUO-1", 1);
    patchQuotationLineSalesAttachments("QUO-1", 1, []);
    const again = await fetchQuotationLineSalesCached("QUO-1", 1);
    expect(again.attachments).toEqual([]);
    expect(getQuotationLineItemSales).toHaveBeenCalledTimes(1);
  });

  it("không tạo entry mới khi dòng chưa có trong cache", async () => {
    patchQuotationLineSalesAttachments("QUO-1", 2, [file]);
    getQuotationLineItemSales.mockResolvedValue({ lineNumber: 2, attachments: [] });
    await fetchQuotationLineSalesCached("QUO-1", 2);
    expect(getQuotationLineItemSales).toHaveBeenCalledTimes(1);
  });
});
