import { useEffect, useState } from "react";
import { clearQuotationLineQaCache } from "./quotationLineQaCache";
import { clearQuotationLineRndCache } from "./quotationLineRndCache";
import { clearQuotationLineSalesCache } from "./quotationLineSalesCache";

/**
 * Để mỗi lần mở lại màn đều GET chi tiết SKU mới từ server.
 * - QA, R&D: xóa khi mở màn (hoặc đổi mã), ngay trong lần render đầu vì form dựng state từ cache.
 * - Sales: xóa khi rời màn (hoặc đổi mã).
 */
export function useFreshLineCaches(quotationCode: string | null | undefined): void {
  const [openedCode, setOpenedCode] = useState<string | null>(null);
  if (quotationCode && openedCode !== quotationCode) {
    setOpenedCode(quotationCode);
    clearQuotationLineQaCache(quotationCode);
    clearQuotationLineRndCache(quotationCode);
  }

  useEffect(() => {
    if (!quotationCode) return;
    return () => clearQuotationLineSalesCache(quotationCode);
  }, [quotationCode]);
}
