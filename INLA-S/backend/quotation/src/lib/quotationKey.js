/** Natural key after DB migration `032` (`quotations.quotation_code` PK). */
function quotationCode(rowOrCode) {
  if (rowOrCode == null) return null;
  if (typeof rowOrCode === "string") return rowOrCode;
  return rowOrCode.quotation_code ?? rowOrCode.code ?? null;
}

module.exports = { quotationCode };