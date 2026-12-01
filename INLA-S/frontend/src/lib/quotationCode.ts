/**
 * Codes stored on `quotations.quotation_code`.
 * New rows: `QUO-YYMMDD-XXX-NN` from `next_quotation_code` (seq 01–99).
 * Older rows that were not rewritten stay `BG-` plus at least six digits.
 */
const QUOTATION_CODE_RE = /^(?:QUO-\d{6}-\d{3}-(?:0[1-9]|[1-9]\d)|BG-\d{6,})$/;

export function isQuotationCode(value: string): boolean {
  return QUOTATION_CODE_RE.test(value.trim());
}
