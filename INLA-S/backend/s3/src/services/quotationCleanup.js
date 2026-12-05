const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const { allowedBuckets, isObjectKeyAllowed } = require("./storagePolicy");

/** Mã báo giá `QUO-YYMMDD-XXX-NNN`; chỉ mã đúng mẫu mới được dọn. */
const QUOTATION_CODE = /^QUO-\d{6}-\d{3}-\d{2,3}$/;

function quotationPrefix(quotationCode) {
  if (typeof quotationCode !== "string" || !QUOTATION_CODE.test(quotationCode)) return null;
  const prefix = `quotations/${quotationCode}/`;
  return isObjectKeyAllowed(prefix) ? prefix : null;
}

/**
 * Xóa mọi object dưới `quotations/{code}/` (file đang dùng, đã xóa mềm, đã upload nhưng chưa lưu).
 * Lỗi S3 ném ra để Lambda (gọi bất đồng bộ) tự thử lại.
 */
async function deleteQuotationObjects(quotationCode, client = new S3Client({})) {
  const prefix = quotationPrefix(quotationCode);
  if (!prefix) {
    const error = new Error("Invalid quotation code or key prefix not allowed.");
    error.name = "ValidationError";
    throw error;
  }
  const bucket = allowedBuckets()[0];
  if (!bucket) throw new Error("Storage is not configured: set ALLOWED_BUCKETS or ATTACHMENTS_BUCKET.");

  let deleted = 0;
  let token;
  do {
    const page = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token })
    );
    const objects = (page.Contents || []).map(({ Key }) => ({ Key }));
    if (objects.length) {
      const result = await client.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: true } })
      );
      if (result.Errors?.length) {
        throw new Error(`DeleteObjects failed for ${result.Errors.length} object(s) under ${prefix}`);
      }
      deleted += objects.length;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);

  return { bucket, prefix, deleted };
}

module.exports = { deleteQuotationObjects, quotationPrefix, QUOTATION_CODE };
