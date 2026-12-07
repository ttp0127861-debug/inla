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
  // QUO-06: QA không còn upload/xem file. Mọi thao tác trên section `qa` (kể cả GET file cũ) → 403,
  // không hỏi quotation. File cũ vẫn nằm trong bucket.
  if (key.section === "qa") return fail(403, "FORBIDDEN", "QA attachments are no longer supported.");
  // Key do client tạo nên không chứng minh được gì: hỏi quotation quyền với báo giá cha trước khi ký.
  const allowed = await checkQuotationAccess(event, input.action, key);
  if (!allowed) return fail(404, "NOT_FOUND", "Quotation not found.");
  const result = await createPresignedUrl(input);
  return json(200, result);
}

module.exports = { handle };
