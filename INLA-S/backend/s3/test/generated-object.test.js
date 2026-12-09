const test = require("node:test");
const assert = require("node:assert/strict");
const { presignGeneratedDownload } = require("../src/services/generatedObject");
const internal = require("../src/handlers/internal");

const CODE = "QUO-261204-123-01";
const HASH = "a".repeat(64);
const KEY = `quotations/${CODE}/print/${HASH}.pdf`;
const saved = { ...process.env };

test.beforeEach(() => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  delete process.env.ALLOWED_BUCKETS;
});
test.afterEach(() => {
  process.env = { ...saved };
});

function fakeSign() {
  const calls = [];
  const sign = async (args) => {
    calls.push(args);
    return { url: `https://s3/${args.action}`, expiresInSeconds: 900, method: "GET" };
  };
  return { calls, sign };
}

test("chỉ ký GET; ép tải về bằng Content-Disposition và Content-Type PDF, không ký PUT", async () => {
  const { calls, sign } = fakeSign();
  const out = await presignGeneratedDownload({ objectKey: KEY, downloadFileName: "YCBG-QUO.pdf" }, sign);
  assert.deepEqual(out, { getUrl: "https://s3/get", expiresInSeconds: 900 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "get");
  assert.equal(calls[0].bucket, "bkt");
  assert.equal(calls[0].objectKey, KEY);
  assert.equal(calls[0].responseContentDisposition, 'attachment; filename="YCBG-QUO.pdf"');
  assert.equal(calls[0].responseContentType, "application/pdf");
});

test("không có downloadFileName thì dùng tên cuối của key", async () => {
  const { calls, sign } = fakeSign();
  await presignGeneratedDownload({ objectKey: KEY }, sign);
  assert.equal(calls[0].responseContentDisposition, `attachment; filename="${HASH}.pdf"`);
});

test("từ chối key ngoài prefix print/ hoặc sai mẫu", async () => {
  const bad = [
    `quotations/${CODE}/1/sales/a.pdf`,
    `quotations/${CODE}/print/a.png`,
    `quotations/${CODE}/print/../x.pdf`,
    `quotations/${CODE}/print/a/b.pdf`,
    `quotations/QUO-1/print/a.pdf`,
    `uploads/${CODE}/print/a.pdf`,
    "",
    null,
  ];
  for (const objectKey of bad) {
    await assert.rejects(presignGeneratedDownload({ objectKey }, fakeSign().sign), { name: "ValidationError" }, String(objectKey));
  }
});

test("từ chối tên tải về xấu và prefix không được phép", async () => {
  const { sign } = fakeSign();
  await assert.rejects(presignGeneratedDownload({ objectKey: KEY, downloadFileName: 'a"; x=' }, sign), { name: "ValidationError" });
  process.env.ALLOWED_KEY_PREFIXES = "uploads/";
  await assert.rejects(presignGeneratedDownload({ objectKey: KEY }, sign), { name: "ValidationError" });
});

test("thiếu bucket → lỗi cấu hình (không phải ValidationError)", async () => {
  delete process.env.ATTACHMENTS_BUCKET;
  await assert.rejects(presignGeneratedDownload({ objectKey: KEY }, fakeSign().sign), (e) => e.name !== "ValidationError");
});

test("handler nội bộ: dữ liệu sai → ok:false, không ném", async () => {
  const out = await internal.handle({ source: "inla.quotation", action: "presignGeneratedDownload", objectKey: "x" });
  assert.deepEqual(out, { ok: false, error: "VALIDATION_ERROR" });
});

test("handler nội bộ nhận action presignGeneratedDownload từ quotation, không từ HTTP", () => {
  assert.equal(internal.isInternalEvent({ source: "inla.quotation", action: "presignGeneratedDownload" }), true);
  assert.equal(internal.isInternalEvent({ routeKey: "POST /storage/presign", source: "inla.quotation" }), false);
});
