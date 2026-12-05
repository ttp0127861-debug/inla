const test = require("node:test");
const assert = require("node:assert/strict");
const { handler } = require("../src/index");

const saved = { ...process.env };
test.beforeEach(() => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  process.env.QUOTATION_LAMBDA_NAME = "inla-s-dev-quotation";
  delete process.env.ALLOWED_BUCKETS;
});
test.afterEach(() => {
  process.env = { ...saved };
});

const presignEvent = (body) => ({
  routeKey: "POST /storage/presign",
  requestContext: { authorizer: { jwt: { claims: { sub: "u1" } } } },
  body: JSON.stringify(body),
});

for (const [label, body] of [
  ["action lạ", { action: "copy", bucket: "bkt", objectKey: "quotations/QUO-261204-123-01/1/sales/a.png" }],
  ["thiếu action", { bucket: "bkt", objectKey: "quotations/QUO-261204-123-01/1/sales/a.png" }],
  ["bucket khác", { action: "get", bucket: "other", objectKey: "quotations/QUO-261204-123-01/1/sales/a.png" }],
  ["key ngoài prefix", { action: "get", bucket: "bkt", objectKey: "customers/a.png" }],
  ["put thiếu contentLength", { action: "put", bucket: "bkt", objectKey: "quotations/QUO-261204-123-01/1/sales/a.png", contentType: "image/png" }],
]) {
  test(`presign sai (${label}) → 400 VALIDATION_ERROR, không phải 500`, async () => {
    const res = await handler(presignEvent(body));
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
  });
}

test("presign không có claims → 401", async () => {
  const res = await handler({ routeKey: "POST /storage/presign", body: "{}" });
  assert.equal(res.statusCode, 401);
});
