/**
 * Object S3 cho tệp đính kèm của seed báo giá dev.
 *
 * Seed ghi dòng `quotation_attachments` (section `sales`, `rnd`). Presign GET chỉ kiểm dòng DB, nên nếu bucket không
 * có object thì người dùng bấm tải về sẽ nhận 404 từ S3. Module này đặt cho mỗi dòng một PDF hợp lệ đúng
 * `object_key`, `mime_type` và `file_size_bytes`, và xóa các object đó khi gỡ seed.
 *
 * Cần quyền AWS ghi vào bucket tệp đính kèm dev, ví dụ `AWS_PROFILE=inla-admin`.
 * - `SEED_ATTACHMENTS_BUCKET`: bucket (mặc định `inla-s-dev-quotation-attachments`).
 * - `AWS_REGION`: vùng (mặc định `ap-southeast-1`).
 */
const { S3Client, PutObjectCommand, DeleteObjectsCommand, HeadBucketCommand } = require("@aws-sdk/client-s3");

const DEFAULT_BUCKET = "inla-s-dev-quotation-attachments";
const DEFAULT_REGION = "ap-southeast-1";
const KEY_PREFIX = "quotations/";
/** S3 DeleteObjects nhận tối đa 1000 key mỗi lần. */
const DELETE_BATCH = 1000;
const PUT_CONCURRENCY = 8;

function seedBucket() {
  const bucket = (process.env.SEED_ATTACHMENTS_BUCKET || DEFAULT_BUCKET).trim();
  // Chặn ghi nhầm sang bucket khác môi trường dev.
  if (!/^inla-s-dev-/.test(bucket)) {
    throw new Error(`SEED_ATTACHMENTS_BUCKET must be a dev bucket (inla-s-dev-*), got ${JSON.stringify(bucket)}.`);
  }
  return bucket;
}

function s3Client() {
  return new S3Client({ region: process.env.AWS_REGION || DEFAULT_REGION });
}

/**
 * PDF 1 trang hợp lệ, dài đúng `size` byte: phần đệm là dòng chú thích PDF (`%…`) đặt trước `%%EOF`,
 * trình đọc PDF bỏ qua. `size` nhỏ hơn PDF tối thiểu thì báo lỗi.
 */
function pdfOfSize(size, title) {
  const head = "%PDF-1.4\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
  ];
  const text = `BT /F1 14 Tf 60 780 Td (${title.replace(/[()\\]/g, "")}) Tj ET`;
  objects.push(`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  let body = head;
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n`;

  const tail = "%%EOF\n";
  const minimum = Buffer.byteLength(body) + Buffer.byteLength(tail) + 2;
  if (size < minimum) throw new Error(`Seed file size ${size} is smaller than the minimal PDF (${minimum} bytes).`);
  const padding = size - Buffer.byteLength(body) - Buffer.byteLength(tail);
  // Dòng chú thích: "%" + ký tự đệm + "\n".
  body += `%${"0".repeat(padding - 2)}\n`;
  const buffer = Buffer.from(body + tail, "latin1");
  if (buffer.length !== size) throw new Error(`Seed PDF length ${buffer.length} != ${size}.`);
  return buffer;
}

function assertSeedKey(key) {
  if (typeof key !== "string" || !key.startsWith(KEY_PREFIX) || key.includes("..")) {
    throw new Error(`Unexpected seed object key ${JSON.stringify(key)}.`);
  }
}

/** Kiểm trước khi ghi DB: có quyền AWS và bucket tồn tại (lỗi thì seed dừng, DB chưa đổi). */
async function checkSeedBucket() {
  const bucket = seedBucket();
  try {
    await s3Client().send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    const reason = error?.name || error?.message || String(error);
    throw new Error(`Cannot reach seed attachments bucket ${bucket} (${reason}). Set AWS_PROFILE=inla-admin (or SEED_ATTACHMENTS_BUCKET).`);
  }
  return bucket;
}

/** Đặt object cho các dòng `{ object_key, mime_type, file_size_bytes }`. Chỉ hỗ trợ PDF (seed chỉ tạo PDF). */
async function putSeedObjects(rows) {
  if (rows.length === 0) return 0;
  const bucket = seedBucket();
  const client = s3Client();
  const queue = [...rows];
  async function worker() {
    for (let row = queue.shift(); row; row = queue.shift()) {
      assertSeedKey(row.object_key);
      if (row.mime_type !== "application/pdf") {
        throw new Error(`Seed attachment ${row.object_key} has MIME ${row.mime_type}; only application/pdf is supported.`);
      }
      const body = pdfOfSize(Number(row.file_size_bytes), row.object_key.split("/").pop());
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: row.object_key, Body: body, ContentType: row.mime_type })
      );
    }
  }
  await Promise.all(Array.from({ length: Math.min(PUT_CONCURRENCY, rows.length) }, worker));
  return rows.length;
}

/** Xóa các object của seed (key không tồn tại vẫn tính là đã xóa). */
async function deleteSeedObjects(keys) {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return 0;
  unique.forEach(assertSeedKey);
  const bucket = seedBucket();
  const client = s3Client();
  for (let i = 0; i < unique.length; i += DELETE_BATCH) {
    const batch = unique.slice(i, i + DELETE_BATCH);
    const result = await client.send(
      new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } })
    );
    if (result.Errors?.length) {
      const first = result.Errors[0];
      throw new Error(`Delete seed objects failed for ${result.Errors.length} key(s), e.g. ${first.Key}: ${first.Code}.`);
    }
  }
  return unique.length;
}

module.exports = { checkSeedBucket, putSeedObjects, deleteSeedObjects, pdfOfSize, seedBucket };
