const { fail } = require("../lib/http");
const { pathParam, readBody } = require("../lib/request");
const { loadQuotationForRead } = require("../services/access");
const { parseQuotationCodeParam } = require("../services/validation");
const { parsePrintBody, requestPrintForm } = require("../services/printForm");

/** POST /quotations/{code}/print — mọi role đọc được báo giá được in; SALES chỉ báo giá của mình (404 nếu không phải). */
async function printForm(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const { form } = parsePrintBody(readBody(event));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  const result = await requestPrintForm(loaded.row, form);
  return result ?? fail(500, "INTERNAL_ERROR", "Unexpected error.");
}

module.exports = { printForm };
