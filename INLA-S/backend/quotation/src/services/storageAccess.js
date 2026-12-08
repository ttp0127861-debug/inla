const { query } = require("inla-s-db");
const { requireQuotationModule, enrichPrincipal, getPrincipal } = require("../middleware/auth");
const { findQuotationHeaderByCode, canReadQuotation } = require("./access");

/**
 * Lambda s3 hỏi trước mỗi presign PUT/GET/DELETE trên `quotations/{code}/{lineNumber}/{section}/{fileName}`.
 * s3 không kết nối DB; quyền với báo giá cha chỉ quyết ở đây. Trả `false` thì s3 trả 404.
 */
const OPERATIONS = new Set(["put", "get", "delete"]);
const SECTIONS = new Set(["sales", "qa", "rnd", "executor_intake", "executor_consolidation"]);
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-\d{2,3}$/;
/** Báo giá đã chốt hoặc đã hủy: không ai upload/xóa file. */
const CLOSED_STATUSES = new Set(["approved", "rejected", "closed", "cancelled"]);
/**
 * Section có tệp: SALES (`sales`), R&D (`rnd`), EXECUTOR (`executor_consolidation`, user decision 2026-12-08).
 * Section khác (`qa`, `executor_intake`): get → 404, put/delete → 403.
 */
const FILE_SECTIONS = new Set(["sales", "rnd", "executor_consolidation"]);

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
 * Chỉ section `sales`, `rnd`, `executor_consolidation` có tệp; section khác (`qa`, `executor_intake`): get → 404,
 * put/delete → 403 (forbidden).
 * - get: mọi role đọc được báo giá (SALES chỉ báo giá của mình; role khác không thấy nháp)
 *   và có dòng `quotation_attachments` khớp code, line, section, tên file (kể cả đã xóa mềm).
 * - put/delete `sales`: chỉ SALES chủ khi báo giá còn là nháp.
 * - put/delete `rnd`: chỉ R&D khi báo giá ở `qa_rnd_review` (QUO-07); role khác hoặc trạng thái khác → 403 (forbidden).
 * - put/delete `executor_consolidation`: chỉ EXECUTOR khi báo giá ở `executor_consolidation` (QUO-08); khác → 403.
 *   Không đòi dòng attachment: PUT chạy trước/song song lúc lưu, DELETE chạy sau khi DB đã xóa dòng.
 */
async function checkStorageAccess(input) {
  return (await storageAccessDecision(input)).allowed;
}

/**
 * Như `checkStorageAccess` nhưng nói rõ lý do: `{ allowed: false, forbidden: true }` → s3 trả 403 khi put/delete
 * section khác `sales`/`rnd`, hoặc người gọi đọc được báo giá nhưng không được thêm/xóa file `rnd` (không phải R&D
 * hoặc báo giá không ở `qa_rnd_review`). Mọi trường hợp từ chối khác chỉ `{ allowed: false }` → s3 trả 404.
 */
async function storageAccessDecision(input) {
  const parsed = parseInput(input);
  if (!parsed) return { allowed: false };
  // Chỉ section trong FILE_SECTIONS có tệp; s3 cũng chặn trước khi hỏi. Chặn thêm ở đây cho chắc.
  if (!FILE_SECTIONS.has(parsed.section)) {
    return parsed.operation === "get" ? { allowed: false } : { allowed: false, forbidden: true };
  }

  const event = { requestContext: input.requestContext, headers: input.headers || {} };
  if (requireQuotationModule(event)) return { allowed: false };
  await enrichPrincipal(event);
  const { role } = getPrincipal(event);

  const row = await findQuotationHeaderByCode(parsed.quotationCode);
  if (!row || !canReadQuotation(event, row)) return { allowed: false };
  if (parsed.operation === "get") return { allowed: await attachmentExists(parsed) };

  if (parsed.section === "rnd") {
    const ok = role === "R&D" && row.workflow_status === "qa_rnd_review";
    return ok ? { allowed: true } : { allowed: false, forbidden: true };
  }
  if (parsed.section === "executor_consolidation") {
    const ok = role === "EXECUTOR" && row.workflow_status === "executor_consolidation";
    return ok ? { allowed: true } : { allowed: false, forbidden: true };
  }
  // Section `sales`: SALES chủ (canReadQuotation đã giới hạn SALES vào báo giá của mình) khi còn nháp.
  return { allowed: role === "SALES" && row.workflow_status === "draft" };
}

module.exports = { checkStorageAccess, storageAccessDecision, parseInput, SECTIONS, FILE_SECTIONS, CLOSED_STATUSES };
