const { query } = require("inla-s-db");
const { requireQuotationModule, enrichPrincipal, getPrincipal } = require("../middleware/auth");
const { findQuotationHeaderByCode, canReadQuotation } = require("./access");

/**
 * Lambda s3 hỏi trước mỗi presign PUT/GET/DELETE trên `quotations/{code}/{lineNumber}/{section}/{fileName}`.
 * s3 không kết nối DB; quyền với báo giá cha chỉ quyết ở đây. Trả `false` thì s3 trả 404.
 */
const OPERATIONS = new Set(["put", "get", "delete"]);
const SECTIONS = new Set(["sales", "qa", "rnd", "executor_intake", "executor_consolidation", "accounting"]);
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-\d{2,3}$/;
/** Báo giá đã chốt hoặc đã hủy: không ai upload/xóa file. */
const CLOSED_STATUSES = new Set(["approved", "rejected", "cancelled"]);

function parseInput(input) {
  const operation = typeof input?.operation === "string" ? input.operation : "";
  const quotationCode = typeof input?.quotationCode === "string" ? input.quotationCode : "";
  const lineNumber = input?.lineNumber;
  const section = typeof input?.section === "string" ? input.section : "";
  const fileName = typeof input?.fileName === "string" ? input.fileName : "";
  if (!OPERATIONS.has(operation)) return null;
  if (!QUOTATION_CODE_RE.test(quotationCode)) return null;
  if (!Number.isInteger(lineNumber) || lineNumber < 1) return null;
  if (!SECTIONS.has(section)) return null;
  if (!fileName || fileName.includes("/")) return null;
  return { operation, quotationCode, lineNumber, section, fileName };
}

async function attachmentExists({ quotationCode, lineNumber, section, fileName }) {
  const result = await query(
    `SELECT EXISTS (
       SELECT 1 FROM quotation_attachments
       WHERE quotation_code = $1 AND line_number = $2
         AND section = $3::attachment_section_enum AND attachment = $4
     ) AS ok`,
    [quotationCode, lineNumber, section, fileName]
  );
  return result.rows[0]?.ok === true;
}

/**
 * - get: role đọc được báo giá (SALES chỉ báo giá của mình; role khác không thấy nháp)
 *   và có dòng `quotation_attachments` khớp code, line, section, tên file (kể cả đã xóa mềm).
 * - put/delete: role đọc được báo giá, không phải ADMIN, báo giá chưa chốt/hủy.
 *   Section `sales`: chỉ SALES chủ khi báo giá còn là nháp.
 *   Section khác: tạm theo quyền đọc; điều kiện «task của role đang mở» làm cùng tính năng xử lý báo giá.
 *   Không đòi dòng attachment: PUT chạy trước/song song lúc lưu, DELETE chạy sau khi DB đã xóa dòng.
 */
async function checkStorageAccess(input) {
  const parsed = parseInput(input);
  if (!parsed) return false;
  // QUO-06: section `qa` không còn dùng; s3 trả 403 trước khi hỏi. Chặn thêm ở đây cho chắc.
  if (parsed.section === "qa") return false;

  const event = { requestContext: input.requestContext, headers: input.headers || {} };
  if (requireQuotationModule(event)) return false;
  await enrichPrincipal(event);
  const { role } = getPrincipal(event);

  const row = await findQuotationHeaderByCode(parsed.quotationCode);
  if (!row || !canReadQuotation(event, row)) return false;

  if (parsed.operation === "get") return attachmentExists(parsed);

  if (role === "ADMIN") return false;
  if (CLOSED_STATUSES.has(row.workflow_status)) return false;
  if (parsed.section === "sales") return role === "SALES" && row.workflow_status === "draft";
  return true;
}

module.exports = { checkStorageAccess, parseInput, SECTIONS, CLOSED_STATUSES };
