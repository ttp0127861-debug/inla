const { S3Client, GetObjectCommand, HeadObjectCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const { allowedBuckets, isObjectKeyAllowed, assertSafeObjectKey } = require("./storagePolicy");
const { createPresignedUrl } = require("./presign");

/**
 * Lambda s3 là nơi DUY NHẤT thao tác trực tiếp lên S3. Lambda file-generator (không có quyền S3) nhờ s3 qua event nội bộ:
 * đọc template, kiểm tra file đã có, ghi PDF in form. File in: `quotations/{code}/print/{hash}.pdf`.
 * Không dùng `parseQuotationKey` vì key này không có `{lineNumber}/{section}`.
 */
const GENERATED_KEY_RE = /^quotations\/(QUO-\d{6}-\d{3}-\d{2,3})\/print\/([A-Za-z0-9._-]{1,120}\.pdf)$/;
/** Template và asset (logo) in form nằm dưới `templates/`; chỉ đọc, không ghi, và không qua API Gateway. */
const TEMPLATE_KEY_RE = /^templates\/[A-Za-z0-9_./-]{1,200}$/;
const PDF = "application/pdf";
/** Tag gắn vào mọi file do hệ thống sinh; luật lifecycle của bucket (terraform) xóa file có tag này sau 7 ngày. */
const APP_GENERATED_TAG = "kind=app-generated";
/** Lambda Invoke đồng bộ giới hạn 6 MB; PDF đi qua dạng base64 (+33%), nên chặn ở 4 MB (template/asset: 3 MB). */
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_TEMPLATE_BYTES = 3 * 1024 * 1024;
/** Tên file tải về: chỉ ký tự an toàn cho header Content-Disposition. */
const DOWNLOAD_NAME_RE = /^[A-Za-z0-9._-]{1,120}$/;

let defaultClient;
function s3Client() {
  if (!defaultClient) defaultClient = new S3Client({});
  return defaultClient;
}

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function bucketOrThrow() {
  const bucket = allowedBuckets()[0];
  if (!bucket) throw new Error("Storage is not configured: set ALLOWED_BUCKETS or ATTACHMENTS_BUCKET.");
  return bucket;
}

function assertGeneratedKey(objectKey) {
  if (!assertSafeObjectKey(objectKey) || !GENERATED_KEY_RE.test(objectKey)) {
    throw validationError("objectKey must be quotations/{quotationCode}/print/{fileName}.pdf.");
  }
  if (!isObjectKeyAllowed(objectKey)) throw validationError("objectKey prefix is not allowed.");
}

function assertTemplateKey(objectKey) {
  if (!assertSafeObjectKey(objectKey) || !TEMPLATE_KEY_RE.test(objectKey)) {
    throw validationError("objectKey must be templates/{path}.");
  }
}

function isNotFound(e) {
  return Boolean(
    e && (e.name === "NoSuchKey" || e.name === "NotFound" || e.Code === "NoSuchKey" || e.$metadata?.httpStatusCode === 404)
  );
}

/**
 * Xin URL tải về (GET) cho một object sinh tự động; trình duyệt tải thẳng, tên file do `downloadFileName`.
 * Caller (quotation) đã kiểm quyền báo giá và file-generator đã xác nhận file có trên S3; ở đây chỉ khóa key.
 * Lỗi dữ liệu → ValidationError; lỗi S3/cấu hình → ném thẳng.
 */
async function presignGeneratedDownload({ objectKey, downloadFileName }, sign = createPresignedUrl) {
  assertGeneratedKey(objectKey);
  if (downloadFileName != null && !DOWNLOAD_NAME_RE.test(downloadFileName)) {
    throw validationError("downloadFileName is invalid.");
  }
  const bucket = bucketOrThrow();

  const get = await sign({
    action: "get",
    bucket,
    objectKey,
    responseContentDisposition: `attachment; filename="${downloadFileName || objectKey.split("/").pop()}"`,
    responseContentType: PDF,
  });
  return { getUrl: get.url, expiresInSeconds: get.expiresInSeconds };
}

/**
 * Đọc template hoặc asset dưới `templates/`. Trả `{ found: false }` khi không có (404);
 * ngược lại `{ found: true, bodyBase64, etag }`. Lỗi khác (403, mạng) ném thẳng, không coi là "không có".
 */
async function readTemplateObject({ objectKey }, client = s3Client()) {
  assertTemplateKey(objectKey);
  const bucket = bucketOrThrow();
  let res;
  try {
    res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
  } catch (e) {
    if (isNotFound(e)) return { found: false };
    throw e;
  }
  const body = Buffer.from(await res.Body.transformToByteArray());
  if (body.length > MAX_TEMPLATE_BYTES) throw validationError("template object is too large.");
  return { found: true, bodyBase64: body.toString("base64"), etag: String(res.ETag || "") };
}

/** File in đã có trên S3 chưa. 404 → false; 403 và lỗi khác ném thẳng (không được coi là "chưa có"). */
async function generatedObjectExists({ objectKey }, client = s3Client()) {
  assertGeneratedKey(objectKey);
  const bucket = bucketOrThrow();
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
    return { exists: true };
  } catch (e) {
    if (isNotFound(e)) return { exists: false };
    throw e;
  }
}

/** Ghi PDF in form lên key cố định, kèm tag để lifecycle tự xóa. Nội dung phải là PDF thật (%PDF-). */
async function putGeneratedObject({ objectKey, bodyBase64 }, client = s3Client()) {
  assertGeneratedKey(objectKey);
  if (typeof bodyBase64 !== "string" || !bodyBase64) throw validationError("bodyBase64 is required.");
  const body = Buffer.from(bodyBase64, "base64");
  if (!body.length || body.length > MAX_PDF_BYTES) throw validationError("PDF size is out of range.");
  if (body.subarray(0, 5).toString("latin1") !== "%PDF-") throw validationError("body is not a PDF.");
  const bucket = bucketOrThrow();
  await client.send(
    new PutObjectCommand({ Bucket: bucket, Key: objectKey, Body: body, ContentType: PDF, Tagging: APP_GENERATED_TAG })
  );
  return { bytes: body.length };
}

module.exports = {
  presignGeneratedDownload,
  readTemplateObject,
  generatedObjectExists,
  putGeneratedObject,
  GENERATED_KEY_RE,
  TEMPLATE_KEY_RE,
  APP_GENERATED_TAG,
};
