const { json, fail } = require("../lib/http");
const { readBody } = require("../lib/request");
const { parsePresignRequest } = require("../services/validation");
const { parseQuotationKey, FILE_SECTIONS } = require("../services/storageKey");
const { quotationAccessDecision } = require("../services/quotationAccess");
const { createPresignedUrl } = require("../services/presign");

async function handle(event) {
  const body = readBody(event);
  const input = parsePresignRequest(body);
  const key = parseQuotationKey(input.objectKey);
  // Chỉ SALES (`sales`), R&D (`rnd`) và EXECUTOR (`executor_consolidation`) có tệp. Section khác (`qa`,
  // `executor_intake`): GET → 404, PUT/DELETE → 403, không hỏi quotation. File cũ vẫn nằm trong bucket.
  if (!FILE_SECTIONS.has(key.section)) {
    return input.action === "get"
      ? fail(404, "NOT_FOUND", "File not found.")
      : fail(403, "FORBIDDEN", "Only sales, rnd and executor_consolidation sections accept files.");
  }
  // Key do client tạo nên không chứng minh được gì: hỏi quotation quyền với báo giá cha trước khi ký.
  const access = await quotationAccessDecision(event, input.action, key);
  // quotation nói rõ «đọc được nhưng không được ghi» (vd. file `rnd` của role khác R&D) → 403; từ chối khác → 404.
  if (access.forbidden) return fail(403, "FORBIDDEN", "Not allowed to change files of this section.");
  if (!access.allowed) return fail(404, "NOT_FOUND", "Quotation not found.");
  const result = await createPresignedUrl(input);
  return json(200, result);
}

module.exports = { handle };
