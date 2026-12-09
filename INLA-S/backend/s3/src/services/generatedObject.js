const { allowedBuckets, isObjectKeyAllowed, assertSafeObjectKey } = require("./storagePolicy");
const { createPresignedUrl } = require("./presign");

/**
 * File do Lambda file-generator sinh ra (PDF in form): `quotations/{code}/print/{hash}.pdf`.
 * Chỉ khóa prefix này; không dùng `parseQuotationKey` vì không có `{lineNumber}/{section}`.
 * File-generator tự ghi lên S3 bằng role của nó, nên ở đây chỉ ký URL tải về (GET).
 */
const GENERATED_KEY_RE = /^quotations\/(QUO-\d{6}-\d{3}-\d{2,3})\/print\/([A-Za-z0-9._-]{1,120}\.pdf)$/;
const PDF = "application/pdf";
/** Tên file tải về: chỉ ký tự an toàn cho header Content-Disposition. */
const DOWNLOAD_NAME_RE = /^[A-Za-z0-9._-]{1,120}$/;

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

/**
 * Xin URL tải về (GET) cho một object sinh tự động; trình duyệt tải thẳng, tên file do `downloadFileName`.
 * Caller (quotation) đã kiểm quyền báo giá và file-generator đã xác nhận file có trên S3; ở đây chỉ khóa key.
 * Lỗi dữ liệu → ValidationError; lỗi S3/cấu hình → ném thẳng.
 */
async function presignGeneratedDownload({ objectKey, downloadFileName }, sign = createPresignedUrl) {
  if (!assertSafeObjectKey(objectKey) || !GENERATED_KEY_RE.test(objectKey)) {
    throw validationError("objectKey must be quotations/{quotationCode}/print/{fileName}.pdf.");
  }
  if (!isObjectKeyAllowed(objectKey)) throw validationError("objectKey prefix is not allowed.");
  if (downloadFileName != null && !DOWNLOAD_NAME_RE.test(downloadFileName)) {
    throw validationError("downloadFileName is invalid.");
  }
  const bucket = allowedBuckets()[0];
  if (!bucket) throw new Error("Storage is not configured: set ALLOWED_BUCKETS or ATTACHMENTS_BUCKET.");

  const get = await sign({
    action: "get",
    bucket,
    objectKey,
    responseContentDisposition: `attachment; filename="${downloadFileName || objectKey.split("/").pop()}"`,
    responseContentType: PDF,
  });
  return { getUrl: get.url, expiresInSeconds: get.expiresInSeconds };
}

module.exports = { presignGeneratedDownload, GENERATED_KEY_RE };
