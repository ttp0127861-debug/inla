const test = require("node:test");
const assert = require("node:assert/strict");
const {
  presignGeneratedDownload,
  generatedObjectExists,
  putGeneratedObject,
  APP_GENERATED_TAG,
} = require("../src/services/generatedObject");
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

/** S3 giả: ghi lại lệnh nhận được; `handlers` trả/ném theo tên lệnh. */
function fakeS3(handlers) {
  const sent = [];
  return {
    sent,
    async send(cmd) {
      sent.push({ name: cmd.constructor.name, input: cmd.input });
      return handlers[cmd.constructor.name](cmd.input);
    },
  };
}
function s3Err(name, status) {
  const e = new Error(name);
  e.name = name;
  e.$metadata = { httpStatusCode: status };
  return e;
}
const PDF_B64 = Buffer.from("%PDF-1.7 nội dung").toString("base64");

test("tag của file sinh tự động là kind=app-generated (lifecycle xóa sau 7 ngày lọc theo tag này)", () => {
  assert.equal(APP_GENERATED_TAG, "kind=app-generated");
});

test("putGeneratedObject: ghi PDF kèm ContentType pdf và tag kind=app-generated", async () => {
  const s3 = fakeS3({ PutObjectCommand: async () => ({}) });
  const out = await putGeneratedObject({ objectKey: KEY, bodyBase64: PDF_B64 }, s3);
  assert.deepEqual(out, { bytes: Buffer.from(PDF_B64, "base64").length });
  const put = s3.sent[0].input;
  assert.equal(put.Bucket, "bkt");
  assert.equal(put.Key, KEY);
  assert.equal(put.ContentType, "application/pdf");
  assert.equal(put.Tagging, "kind=app-generated");
  assert.equal(put.Body.subarray(0, 5).toString(), "%PDF-");
});

test("putGeneratedObject: từ chối key sai, nội dung không phải PDF, rỗng, quá lớn — không gọi S3", async () => {
  const s3 = fakeS3({ PutObjectCommand: async () => ({}) });
  const big = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(4 * 1024 * 1024)]).toString("base64");
  const cases = [
    { objectKey: "templates/a.pdf", bodyBase64: PDF_B64 },
    { objectKey: `quotations/${CODE}/1/sales/a.pdf`, bodyBase64: PDF_B64 },
    { objectKey: `quotations/${CODE}/print/../x.pdf`, bodyBase64: PDF_B64 },
    { objectKey: KEY, bodyBase64: Buffer.from("MZ not a pdf").toString("base64") },
    { objectKey: KEY, bodyBase64: "" },
    { objectKey: KEY, bodyBase64: undefined },
    { objectKey: KEY, bodyBase64: big },
  ];
  for (const c of cases) {
    await assert.rejects(putGeneratedObject(c, s3), { name: "ValidationError" }, String(c.objectKey));
  }
  assert.equal(s3.sent.length, 0);
});

test("generatedObjectExists: có → true, 404 → false, 403 và lỗi khác ném (không coi là chưa có)", async () => {
  assert.deepEqual(await generatedObjectExists({ objectKey: KEY }, fakeS3({ HeadObjectCommand: async () => ({}) })), { exists: true });
  assert.deepEqual(
    await generatedObjectExists({ objectKey: KEY }, fakeS3({ HeadObjectCommand: async () => { throw s3Err("NotFound", 404); } })),
    { exists: false }
  );
  await assert.rejects(generatedObjectExists({ objectKey: KEY }, fakeS3({ HeadObjectCommand: async () => { throw s3Err("Forbidden", 403); } })), {
    name: "Forbidden",
  });
  await assert.rejects(generatedObjectExists({ objectKey: "quotations/x" }, fakeS3({})), { name: "ValidationError" });
});

test("handler nội bộ: mỗi nguồn chỉ gọi action của mình", async () => {
  const gen = (action) => internal.handle({ source: "inla.file-generator", action, objectKey: "x" });
  const quo = (action) => internal.handle({ source: "inla.quotation", action, objectKey: "x" });
  // file-generator không được xin URL tải hay xóa báo giá
  assert.deepEqual(await gen("presignGeneratedDownload"), { ok: false, error: "UNKNOWN_ACTION" });
  assert.deepEqual(await gen("deleteQuotationObjects"), { ok: false, error: "UNKNOWN_ACTION" });
  // quotation không được kiểm tra hay ghi file in; không còn action đọc template
  for (const a of ["readTemplateObject", "generatedObjectExists", "putGeneratedObject"]) {
    assert.deepEqual(await quo(a), { ok: false, error: "UNKNOWN_ACTION" }, a);
  }
  // dữ liệu sai của action hợp lệ → VALIDATION_ERROR (không ném)
  for (const a of ["generatedObjectExists", "putGeneratedObject"]) {
    assert.deepEqual(await gen(a), { ok: false, error: "VALIDATION_ERROR" }, a);
  }
  // template/logo nằm trong zip của file-generator: s3 không còn action đọc template
  assert.deepEqual(await gen("readTemplateObject"), { ok: false, error: "UNKNOWN_ACTION" });
  assert.deepEqual(await internal.handle({ source: "lạ", action: "putGeneratedObject" }), { ok: false, error: "UNKNOWN_ACTION" });
});

test("isInternalEvent nhận nguồn file-generator, không nhận event có routeKey", () => {
  assert.equal(internal.isInternalEvent({ source: "inla.file-generator", action: "putGeneratedObject" }), true);
  assert.equal(internal.isInternalEvent({ routeKey: "GET /x", source: "inla.file-generator" }), false);
  assert.equal(internal.isInternalEvent({ source: "toString" }), false);
  assert.equal(internal.isInternalEvent({ source: "khác" }), false);
});
