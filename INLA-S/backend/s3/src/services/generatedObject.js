const { allowedBuckets, isObjectKeyAllowed, assertSafeObjectKey } = require("./storagePolicy");
const { createPresignedUrl } = require("./presign");

/**
 * File do Lambda file-generator sinh ra (PDF in form): `quotations/{code}/print/{tên}.pdf`.
 * Chỉ khóa prefix này; không dùng `parseQuotationKey` vì không có `{lineNumber}/{section}`.
 */
const GENERATED_KEY_RE = /^quotations\/(QUO-\d{6}-\d{3}-\d{2,3})\/print\/([A-Za-z0-9._-]{1,120}\.pdf)$/;
const ALLOWED_CONTENT_TYPES = new Set(["application/pdf"]);
/** Tên file tải về: chỉ ký tự an toàn cho header Content-Disposition. */
const DOWNLOAD_NAME_RE = /^[A-Za-z0-9._-]{1,120}$/;

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

/**
 * Xin cặp URL ký sẵn cho một object sinh tự động: PUT (cho file-generator) và GET (cho trình duyệt).
 * Caller (quotation) đã kiểm quyền báo giá; ở đây chỉ khóa key và loại nội dung.
 * Lỗi dữ liệu → ValidationError; lỗi S3/cấu hình → ném thẳng.
 */
async function presignGeneratedObject({ objectKey, contentType, downloadFileName }, sign = createPresignedUrl) {
  if (!assertSafeObjectKey(objectKey) || !GENERATED_KEY_RE.test(objectKey)) {
    throw validationError("objectKey must be quotations/{quotationCode}/print/{fileName}.pdf.");
  }
  if (!isObjectKeyAllowed(objectKey)) throw validationError("objectKey prefix is not allowed.");
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) throw validationError("contentType is not allowed.");
  if (downloadFileName != null && !DOWNLOAD_NAME_RE.test(downloadFileName)) {
    throw validationError("downloadFileName is invalid.");
  }
  const bucket = allowedBuckets()[0];
  if (!bucket) throw new Error("Storage is not configured: set ALLOWED_BUCKETS or ATTACHMENTS_BUCKET.");

  const put = await sign({ action: "put", bucket, objectKey, contentType });
  const get = await sign({
    action: "get",
    bucket,
    objectKey,
    responseContentDisposition: `attachment; filename="${downloadFileName || objectKey.split("/").pop()}"`,
    responseContentType: contentType,
  });
  return { putUrl: put.url, getUrl: get.url, expiresInSeconds: put.expiresInSeconds, contentType };
}

module.exports = { presignGeneratedObject, GENERATED_KEY_RE };
