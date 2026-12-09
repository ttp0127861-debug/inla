const test = require("node:test");
const assert = require("node:assert/strict");
const { presignGeneratedObject } = require("../src/services/generatedObject");
const internal = require("../src/handlers/internal");

const CODE = "QUO-261204-123-01";
const KEY = `quotations/${CODE}/print/sales-20261209-101500.pdf`;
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
    return { url: `https://s3/${args.action}`, expiresInSeconds: 900, method: args.action === "put" ? "PUT" : "GET" };
  };
  return { calls, sign };
}

test("trả cặp PUT/GET; PUT ký contentType, GET ép tải về bằng Content-Disposition", async () => {
  const { calls, sign } = fakeSign();
  const out = await presignGeneratedObject(
    { objectKey: KEY, contentType: "application/pdf", downloadFileName: "YCBG-QUO.pdf" },
    sign,
  );
  assert.deepEqual(out, { putUrl: "https://s3/put", getUrl: "https://s3/get", expiresInSeconds: 900, contentType: "application/pdf" });
  const [put, get] = calls;
  assert.equal(put.action, "put");
  assert.equal(put.contentType, "application/pdf");
  assert.equal(put.bucket, "bkt");
  assert.equal(put.objectKey, KEY);
  assert.equal(get.action, "get");
  assert.equal(get.responseContentDisposition, 'attachment; filename="YCBG-QUO.pdf"');
});

test("không có downloadFileName thì dùng tên cuối của key", async () => {
  const { calls, sign } = fakeSign();
  await presignGeneratedObject({ objectKey: KEY, contentType: "application/pdf" }, sign);
  assert.equal(calls[1].responseContentDisposition, 'attachment; filename="sales-20261209-101500.pdf"');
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
    await assert.rejects(presignGeneratedObject({ objectKey, contentType: "application/pdf" }, fakeSign().sign), { name: "ValidationError" }, String(objectKey));
  }
});

test("từ chối contentType ngoài danh sách, tên tải về xấu, prefix không được phép", async () => {
  const { sign } = fakeSign();
  await assert.rejects(presignGeneratedObject({ objectKey: KEY, contentType: "text/html" }, sign), { name: "ValidationError" });
  await assert.rejects(
    presignGeneratedObject({ objectKey: KEY, contentType: "application/pdf", downloadFileName: 'a"; x=' }, sign),
    { name: "ValidationError" },
  );
  process.env.ALLOWED_KEY_PREFIXES = "uploads/";
  await assert.rejects(presignGeneratedObject({ objectKey: KEY, contentType: "application/pdf" }, sign), { name: "ValidationError" });
});

test("thiếu bucket → lỗi cấu hình (không phải ValidationError)", async () => {
  delete process.env.ATTACHMENTS_BUCKET;
  await assert.rejects(presignGeneratedObject({ objectKey: KEY, contentType: "application/pdf" }, fakeSign().sign), (e) => e.name !== "ValidationError");
});

test("handler nội bộ: dữ liệu sai → ok:false, không ném", async () => {
  const out = await internal.handle({ source: "inla.quotation", action: "presignGeneratedObject", objectKey: "x", contentType: "application/pdf" });
  assert.deepEqual(out, { ok: false, error: "VALIDATION_ERROR" });
});

test("handler nội bộ nhận action presignGeneratedObject từ quotation, không từ HTTP", () => {
  assert.equal(internal.isInternalEvent({ source: "inla.quotation", action: "presignGeneratedObject" }), true);
  assert.equal(internal.isInternalEvent({ routeKey: "POST /storage/presign", source: "inla.quotation" }), false);
});
