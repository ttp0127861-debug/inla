/**
 * Codes stored on `quotations.quotation_code`.
 * `QUO-YYMMDD-XXX-NN` from `next_quotation_code` (seq 01–99) is the only accepted format.
 */
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-(?:0[1-9]|[1-9]\d)$/;

export function isQuotationCode(value: string): boolean {
  return QUOTATION_CODE_RE.test(value.trim());
}
