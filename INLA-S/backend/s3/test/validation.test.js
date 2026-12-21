const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePresignRequest } = require("../src/services/validation");
const { assertSafeObjectKey } = require("../src/services/storagePolicy");

const saved = {
  ALLOWED_BUCKETS: process.env.ALLOWED_BUCKETS,
  ATTACHMENTS_BUCKET: process.env.ATTACHMENTS_BUCKET,
  ALLOWED_KEY_PREFIXES: process.env.ALLOWED_KEY_PREFIXES,
};

test.afterEach(() => {
  if (saved.ALLOWED_BUCKETS === undefined) delete process.env.ALLOWED_BUCKETS;
  else process.env.ALLOWED_BUCKETS = saved.ALLOWED_BUCKETS;
  if (saved.ATTACHMENTS_BUCKET === undefined) delete process.env.ATTACHMENTS_BUCKET;
  else process.env.ATTACHMENTS_BUCKET = saved.ATTACHMENTS_BUCKET;
  if (saved.ALLOWED_KEY_PREFIXES === undefined) delete process.env.ALLOWED_KEY_PREFIXES;
  else process.env.ALLOWED_KEY_PREFIXES = saved.ALLOWED_KEY_PREFIXES;
});

function withPolicy(fn) {
  process.env.ALLOWED_BUCKETS = "bucket-a,bucket-b";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/,uploads/";
  return fn();
}

test("parsePresignRequest accepts get", () => {
  withPolicy(() => {
    const out = parsePresignRequest({
      action: "get",
      bucket: "bucket-a",
      objectKey: "quotations/q1/file.pdf",
    });
    assert.equal(out.action, "get");
    assert.equal(out.bucket, "bucket-a");
    assert.equal(out.objectKey, "quotations/q1/file.pdf");
  });
});

test("parsePresignRequest requires put fields", () => {
  withPolicy(() => {
    assert.throws(
      () =>
        parsePresignRequest({
          action: "put",
          bucket: "bucket-a",
          objectKey: "quotations/x",
          contentType: "application/pdf",
        }),
      (err) => err.name === "ValidationError" && err.message.includes("contentLength")
    );
  });
});

test("parsePresignRequest rejects disallowed bucket", () => {
  withPolicy(() => {
    assert.throws(
      () =>
        parsePresignRequest({
          action: "get",
          bucket: "other",
          objectKey: "quotations/x",
        }),
      (err) => err.name === "ValidationError" && err.message.includes("bucket")
    );
  });
});

test("parsePresignRequest rejects key prefix", () => {
  withPolicy(() => {
    assert.throws(
      () =>
        parsePresignRequest({
          action: "get",
          bucket: "bucket-a",
          objectKey: "secret/file.pdf",
        }),
      (err) => err.name === "ValidationError" && err.message.includes("prefix")
    );
  });
});

test("parsePresignRequest rejects invalid action", () => {
  withPolicy(() => {
    assert.throws(
      () =>
        parsePresignRequest({
          action: "copy",
          bucket: "bucket-a",
          objectKey: "quotations/x",
        }),
      (err) => err.name === "ValidationError"
    );
  });
});

const QUOTATION_KEY = "quotations/QUO-261201-963-01/3/sales/bao-gia.pdf";

test("assertSafeObjectKey accepts quotation-style path", () => {
  assert.equal(assertSafeObjectKey(QUOTATION_KEY), true);
  assert.equal(assertSafeObjectKey("quotations/QUO-261201-963-02/12/executor_consolidation/line item (2).pdf"), true);
});

test("assertSafeObjectKey rejects traversal and bad separators", () => {
  assert.equal(assertSafeObjectKey("../quotations/x"), false);
  assert.equal(assertSafeObjectKey("quotations/../secret"), false);
  assert.equal(assertSafeObjectKey("/quotations/x"), false);
  assert.equal(assertSafeObjectKey("quotations\\QUO-261201-963-01\\x.pdf"), false);
});

test("parsePresignRequest accepts quotation-style objectKey", () => {
  withPolicy(() => {
    const out = parsePresignRequest({
      action: "put",
      bucket: "bucket-a",
      objectKey: QUOTATION_KEY,
      contentType: "application/pdf",
      contentLength: 1024,
    });
    assert.equal(out.objectKey, QUOTATION_KEY);
  });
});

test("ATTACHMENTS_BUCKET fallback when ALLOWED_BUCKETS unset", () => {
  delete process.env.ALLOWED_BUCKETS;
  process.env.ATTACHMENTS_BUCKET = "only-bucket";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  const out = parsePresignRequest({
    action: "delete",
    bucket: "only-bucket",
    objectKey: "quotations/a/b",
  });
  assert.equal(out.action, "delete");
});
// H8 (chuyển từ IT it/tests/draft/h-api-abnormal.spec.ts): presign sai → ValidationError (handler trả 400).
test("H8 presign sai → ValidationError: action, bucket, key ngoài prefix, traversal, key bắt đầu /, key có \\, thiếu/sai contentLength/contentType", () => {
  const key = "quotations/QUO-000101-000-01/1/sales/a.png";
  const cases = [
    ["action lạ", { action: "list", bucket: "bucket-a", objectKey: key }],
    ["thiếu action", { bucket: "bucket-a", objectKey: key }],
    ["bucket khác", { action: "get", bucket: "some-other-bucket", objectKey: key }],
    ["key ngoài prefix", { action: "get", bucket: "bucket-a", objectKey: "customers/a.png" }],
    ["key traversal", { action: "get", bucket: "bucket-a", objectKey: "quotations/../secret.txt" }],
    ["key bắt đầu /", { action: "get", bucket: "bucket-a", objectKey: "/quotations/a.png" }],
    ["key có \\", { action: "get", bucket: "bucket-a", objectKey: "quotations\\a.png" }],
    ["put thiếu contentLength", { action: "put", bucket: "bucket-a", objectKey: key, contentType: "image/png" }],
    ["put contentLength 0", { action: "put", bucket: "bucket-a", objectKey: key, contentType: "image/png", contentLength: 0 }],
    ["put contentLength âm", { action: "put", bucket: "bucket-a", objectKey: key, contentType: "image/png", contentLength: -5 }],
    ["put thiếu contentType", { action: "put", bucket: "bucket-a", objectKey: key, contentLength: 10 }],
  ];
  withPolicy(() => {
    for (const [label, body] of cases) {
      assert.throws(() => parsePresignRequest(body), (err) => err.name === "ValidationError", label);
    }
  });
});

test("put: giới hạn dung lượng, MIME và đuôi tệp", () => {
  const key = "quotations/QUO-000101-000-01/1/sales/a.pdf";
  const put = (extra) => ({ action: "put", bucket: "bucket-a", objectKey: key, contentType: "application/pdf", contentLength: 1024 * 1024, ...extra });
  withPolicy(() => {
    assert.equal(parsePresignRequest(put({})).contentLength, 1024 * 1024);
    assert.equal(parsePresignRequest(put({ contentLength: 50 * 1024 * 1024 })).contentLength, 50 * 1024 * 1024);
    const bad = (body) => assert.throws(() => parsePresignRequest(body), (e) => e.name === "ValidationError");
    bad(put({ contentLength: 50 * 1024 * 1024 + 1 }));
    bad(put({ contentType: "text/html" }));
    bad(put({ objectKey: "quotations/QUO-000101-000-01/1/sales/a.exe" }));
    bad(put({ objectKey: "quotations/QUO-000101-000-01/1/sales/a.png" }));
  });
});

test("tên tệp chứa «..» hợp lệ cho presign put/get/delete; đoạn . hoặc .. vẫn bị từ chối", () => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  delete process.env.ALLOWED_BUCKETS;
  const objectKey = "quotations/QUO-261201-963-01/1/sales/a..pdf";
  for (const action of ["put", "get", "delete"]) {
    const body = { action, bucket: "bkt", objectKey, contentType: "application/pdf", contentLength: 10 };
    assert.equal(parsePresignRequest(body).objectKey, objectKey, action);
    for (const bad of ["quotations/x/../a.pdf", "quotations/x/./a.pdf", "quotations/x/.."]) {
      assert.throws(() => parsePresignRequest({ ...body, objectKey: bad }), /objectKey is invalid/, `${action} ${bad}`);
    }
  }
});
