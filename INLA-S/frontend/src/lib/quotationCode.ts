/**
 * Codes stored on `quotations.quotation_code`.
 * `QUO-YYMMDD-XXX-NNN` from `next_quotation_code` (seq 001–999) is the only accepted format.
 * Codes issued before migration 048 keep two digits (`…-01` to `…-99`) and stay valid.
 */
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-(?:0[1-9]|[1-9]\d|(?!000)\d{3})$/;

export function isQuotationCode(value: string): boolean {
  return QUOTATION_CODE_RE.test(value.trim());
}
