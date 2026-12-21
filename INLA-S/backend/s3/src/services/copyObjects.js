const { S3Client, CopyObjectCommand, DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const { allowedBuckets, isObjectKeyAllowed, assertSafeObjectKey } = require("./storagePolicy");
const { parseQuotationKey, FILE_SECTIONS } = require("./storageKey");
const { QUOTATION_CODE } = require("./quotationCleanup");

/**
 * Clone báo giá: sao chép file đính kèm sang mã báo giá mới (action nội bộ `copyQuotationObjects`, chỉ Lambda quotation gọi).
 * Key chứa mã báo giá nên không thể dùng lại key nguồn; Lambda này tự dựng key cả hai phía từ (mã, dòng, section, tên file)
 * và chỉ chấp nhận đúng mẫu `quotations/{code}/{lineNumber}/{section}/{fileName}` với section có tệp.
 * Object nguồn không tồn tại (upload hỏng lúc lưu nháp) → bỏ qua file đó, trả trong `missing` (thử lại cũng không chép được).
 * Lỗi khác → xóa các bản đã chép của lần gọi này rồi ném lỗi, để clone bị hủy trọn (không để file mồ côi).
 */
const MAX_FILES = 1000;
const CONCURRENCY = 8;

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

function keyOf(code, file) {
  const key = `quotations/${code}/${file.lineNumber}/${file.section}/${file.fileName}`;
  if (!assertSafeObjectKey(key) || !isObjectKeyAllowed(key)) throw validationError("Object key is not allowed.");
  const parsed = parseQuotationKey(key); // ném ValidationError nếu sai mẫu
  if (!FILE_SECTIONS.has(parsed.section)) throw validationError("Section has no files.");
  return key;
}

/** Trả danh sách `{ from, to }` đã kiểm; mọi sai lệch → ValidationError, chưa chạm S3. */
function planCopies({ sourceCode, targetCode, files }) {
  if (typeof sourceCode !== "string" || !QUOTATION_CODE.test(sourceCode)) throw validationError("Invalid sourceCode.");
  if (typeof targetCode !== "string" || !QUOTATION_CODE.test(targetCode)) throw validationError("Invalid targetCode.");
  if (sourceCode === targetCode) throw validationError("sourceCode and targetCode must differ.");
  if (!Array.isArray(files) || !files.length || files.length > MAX_FILES) {
    throw validationError(`files must have 1..${MAX_FILES} items.`);
  }
  return files.map((file) => {
    if (!file || !Number.isInteger(file.lineNumber) || file.lineNumber < 1) throw validationError("Invalid lineNumber.");
    if (typeof file.section !== "string" || typeof file.fileName !== "string") throw validationError("Invalid file.");
    return { from: keyOf(sourceCode, file), to: keyOf(targetCode, file) };
  });
}

/** `CopySource` là `bucket/key` đã mã hóa từng đoạn (tên file có thể có dấu cách, tiếng Việt). */
function copySource(bucket, key) {
  return `${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** 404 của CopyObject = thiếu object nguồn; `NoSuchBucket` cũng 404 nhưng là lỗi cấu hình. */
function isSourceMissing(error) {
  if (error.name === "NoSuchKey") return true;
  return error.$metadata?.httpStatusCode === 404 && error.name !== "NoSuchBucket";
}

/**
 * Chạy theo từng nhóm `limit` việc. Dùng `allSettled` để mọi việc trong nhóm lỗi đã kết thúc rồi mới ném:
 * nếu ném sớm, việc còn bay có thể ghi object sau lúc dọn và để lại file mồ côi.
 */
async function runLimited(items, limit, task) {
  for (let i = 0; i < items.length; i += limit) {
    const settled = await Promise.allSettled(items.slice(i, i + limit).map((item, j) => task(item, i + j)));
    const failed = settled.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  }
}

/** Dọn các bản đã chép khi một file lỗi; lỗi dọn chỉ ghi log để không che lỗi gốc. */
async function removeCopied(client, bucket, keys) {
  if (!keys.length) return;
  try {
    await client.send(
      new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } })
    );
  } catch (error) {
    console.error(JSON.stringify({ msg: "copy rollback failed", keys: keys.length, error: error.message }));
  }
}

/**
 * Chép từng file nguồn → đích trong cùng bucket. Giữ Content-Type; không chép tag
 * (`TaggingDirective: REPLACE` không kèm tag, để không cần quyền đọc tag của object nguồn).
 */
async function copyQuotationObjects(input, client = s3Client()) {
  const plan = planCopies(input);
  const bucket = bucketOrThrow();
  const copied = [];
  const missingAt = new Set();
  try {
    await runLimited(plan, CONCURRENCY, async ({ from, to }, index) => {
      try {
        await client.send(
          new CopyObjectCommand({
            Bucket: bucket,
            Key: to,
            CopySource: copySource(bucket, from),
            TaggingDirective: "REPLACE",
          })
        );
      } catch (error) {
        if (!isSourceMissing(error)) throw error;
        console.warn(JSON.stringify({ msg: "copy source missing", key: from }));
        missingAt.add(index);
        return;
      }
      copied.push(to);
    });
  } catch (error) {
    await removeCopied(client, bucket, copied);
    throw error;
  }
  const missing = input.files
    .filter((_, i) => missingAt.has(i))
    .map(({ lineNumber, section, fileName }) => ({ lineNumber, section, fileName }));
  return { copied: copied.length, missing };
}

module.exports = { copyQuotationObjects, planCopies, copySource, MAX_FILES };
