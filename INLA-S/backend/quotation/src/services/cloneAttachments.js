const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { query } = require("inla-s-db");
const { fail } = require("../lib/http");

/**
 * Clone báo giá chép luôn file đính kèm (user decision 2026-12-18): file của bước nào đi theo đúng bước đó.
 * Hợp đồng: `openapi.yaml` `POST /quotations/{code}/clone`.
 *
 * Thứ tự: (1) đọc danh sách file đang sống của nguồn, (2) nhờ Lambda s3 chép object sang key của mã mới,
 * (3) caller ghi dòng `quotation_attachments` trong cùng transaction với phần còn lại của bản sao.
 * Object nguồn không còn trên S3 → bỏ qua file đó (không ghi dòng), trả tên trong `missingAttachments` của response.
 * S3 lỗi khác → clone hủy trọn (chưa ghi DB). DB lỗi sau khi S3 đã chép → object mồ côi dưới `quotations/{mã mới}/`,
 * chỉ ghi log (mã mới không ai dùng; dọn tay hoặc để action xóa nháp dọn theo prefix).
 */

/** Section có file đi theo từng bước ADMIN chọn (cộng dồn: QA không có file). */
const ATTACHMENT_SECTIONS_BY_STEP = {
  sales_draft: ["sales"],
  sales_submitted: ["sales"],
  qa_rnd: ["sales", "rnd"],
  executor: ["sales", "rnd", "executor_consolidation"],
};

/** Sales clone nháp của mình: chỉ file Sales. */
const SALES_DRAFT_SECTIONS = ATTACHMENT_SECTIONS_BY_STEP.sales_draft;

/** File đang sống (chưa xóa mềm) của nguồn, thuộc các section cho trước. */
async function listAttachmentsToCopy(sourceCode, sections) {
  const res = await query(
    `SELECT line_number, section::text AS section, attachment, mime_type, file_size_bytes
     FROM quotation_attachments
     WHERE quotation_code = $1 AND deleted_at IS NULL AND section::text = ANY($2::text[])
     ORDER BY line_number, section::text, attachment`,
    [sourceCode, sections]
  );
  return res.rows;
}

function infraFailure(reason, extra = {}) {
  console.error(JSON.stringify({ msg: "clone attachments failed", reason, ...extra }));
  return fail(500, "INTERNAL_ERROR", "Không sao chép được file đính kèm. Vui lòng thử lại sau.");
}

/** Gọi Lambda s3 đồng bộ; FunctionError hoặc payload hỏng → null. */
async function invokeS3Copy(client, functionName, payload) {
  const output = await client.send(
    new InvokeCommand({
      FunctionName: functionName,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify(payload)),
    })
  );
  if (output.FunctionError) return null;
  const text = Buffer.from(output.Payload || []).toString("utf8");
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

const fileId = (lineNumber, section, fileName) => JSON.stringify([lineNumber, section, fileName]);

/**
 * Chép file của nguồn sang mã mới trên S3. Trả `{ files }` (danh sách đã chép, rỗng nếu nguồn không có file; khi rỗng
 * không gọi S3), kèm `missing` nếu có file mất object nguồn, hoặc response lỗi 500 (`statusCode`) nếu thiếu cấu hình / Lambda s3 lỗi: caller trả thẳng, không ghi DB.
 */
async function copyAttachmentObjects({ sourceCode, targetCode, sections }, client = new LambdaClient({})) {
  const files = await listAttachmentsToCopy(sourceCode, sections);
  if (!files.length) return { files };

  const functionName = (process.env.S3_LAMBDA_NAME || "").trim();
  if (!functionName) return infraFailure("S3_LAMBDA_NAME not set", { sourceCode, targetCode });

  let result;
  try {
    result = await invokeS3Copy(client, functionName, {
      source: "inla.quotation",
      action: "copyQuotationObjects",
      sourceCode,
      targetCode,
      files: files.map((f) => ({ lineNumber: f.line_number, section: f.section, fileName: f.attachment })),
    });
  } catch (error) {
    return infraFailure("s3 invoke failed", { sourceCode, targetCode, error: error.message });
  }
  const missing = Array.isArray(result?.missing) ? result.missing : [];
  const missingIds = new Set(missing.map((m) => fileId(m?.lineNumber, m?.section, m?.fileName)));
  const copiedFiles = files.filter((f) => !missingIds.has(fileId(f.line_number, f.section, f.attachment)));
  // `copiedFiles` phải khớp đúng số object đã chép: `missing` lạ / trùng thì không biết file nào có thật.
  if (!result || result.ok !== true || result.copied !== copiedFiles.length || copiedFiles.length + missing.length !== files.length) {
    return infraFailure("s3 copy refused", { sourceCode, targetCode, error: result?.error ?? "NO_RESPONSE" });
  }
  return missing.length ? { files: copiedFiles, missing } : { files: copiedFiles };
}

/**
 * Chạy phần ghi DB của clone. Nếu lỗi sau khi object S3 đã chép, ghi log mã báo giá mới để dọn tay (object mồ côi),
 * rồi ném lại lỗi gốc. Không có file thì không log gì thêm.
 */
async function runLoggingOrphans({ files, targetCode }, work) {
  try {
    return await work();
  } catch (error) {
    if (files.length) {
      console.error(
        JSON.stringify({
          msg: "clone failed after attachment objects were copied; objects left unused",
          targetCode,
          objects: files.length,
          error: error.message,
        })
      );
    }
    throw error;
  }
}

/** Thêm `missingAttachments` vào chi tiết bản sao; không có file bị bỏ qua thì giữ nguyên. */
function withMissingAttachments(detail, missing) {
  return missing?.length ? { ...detail, missingAttachments: missing } : detail;
}

/** Khóa S3 của file ở báo giá mới; khớp `expectedStorageKey` ở attachments.js (nơi kiểm khi upload). */
function targetObjectKey(targetCode, file) {
  return `quotations/${targetCode}/${file.line_number}/${file.section}/${file.attachment}`;
}

/**
 * Ghi dòng `quotation_attachments` cho các file đã chép. Dùng đúng danh sách đã chép (không SELECT lại từ nguồn) để DB
 * khớp S3 dù nguồn nháp bị sửa giữa chừng. `uploaded_by` = người clone. Chạy SAU khi dòng hàng của bản sao đã được tạo (FK).
 * Params: $1 mã mới, $2 người clone, rồi 6 mảng song song.
 */
function attachmentInsertStatement(txn, { targetCode, actor, files }) {
  return txn.query(
    `INSERT INTO quotation_attachments (
       quotation_code, line_number, section, attachment, object_key, mime_type, file_size_bytes, uploaded_by
     )
     SELECT $1, t.line_number, t.section::attachment_section_enum, t.attachment, t.object_key,
       t.mime_type, t.file_size_bytes, $2
     FROM unnest($3::int[], $4::text[], $5::text[], $6::text[], $7::text[], $8::bigint[])
       AS t(line_number, section, attachment, object_key, mime_type, file_size_bytes)`,
    [
      targetCode,
      actor,
      files.map((f) => f.line_number),
      files.map((f) => f.section),
      files.map((f) => f.attachment),
      files.map((f) => targetObjectKey(targetCode, f)),
      files.map((f) => f.mime_type ?? null),
      files.map((f) => f.file_size_bytes),
    ]
  );
}

module.exports = {
  ATTACHMENT_SECTIONS_BY_STEP,
  SALES_DRAFT_SECTIONS,
  listAttachmentsToCopy,
  copyAttachmentObjects,
  attachmentInsertStatement,
  runLoggingOrphans,
  targetObjectKey,
  withMissingAttachments,
};
