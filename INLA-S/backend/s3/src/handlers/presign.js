const { json, fail } = require("../lib/http");
const { readBody } = require("../lib/request");
const { parsePresignRequest } = require("../services/validation");
const { parseQuotationKey } = require("../services/storageKey");
const { checkQuotationAccess } = require("../services/quotationAccess");
const { createPresignedUrl } = require("../services/presign");

async function handle(event) {
  const body = readBody(event);
  const input = parsePresignRequest(body);
  const key = parseQuotationKey(input.objectKey);
  // Key do client tạo nên không chứng minh được gì: hỏi quotation quyền với báo giá cha trước khi ký.
  const allowed = await checkQuotationAccess(event, input.action, key);
  if (!allowed) return fail(404, "NOT_FOUND", "Quotation not found.");
  const result = await createPresignedUrl(input);
  return json(200, result);
}

module.exports = { handle };
