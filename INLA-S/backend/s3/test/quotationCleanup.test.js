const test = require("node:test");
const assert = require("node:assert/strict");
const { ListObjectsV2Command, DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const { deleteQuotationObjects, quotationPrefix } = require("../src/services/quotationCleanup");
const { handler } = require("../src/index");

const CODE = "QUO-261204-123-01";
const saved = { ...process.env };

test.beforeEach(() => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  delete process.env.ALLOWED_BUCKETS;
});
test.afterEach(() => {
  process.env = { ...saved };
});

function fakeClient(pages, deleteErrors = []) {
  const calls = [];
  return {
    calls,
    async send(command) {
      calls.push(command);
      if (command instanceof ListObjectsV2Command) return pages.shift();
      if (command instanceof DeleteObjectsCommand) return { Errors: deleteErrors };
      throw new Error("unexpected command");
    },
  };
}

test("quotationPrefix chỉ nhận mã QUO-YYMMDD-XXX-NNN", () => {
  assert.equal(quotationPrefix(CODE), `quotations/${CODE}/`);
  for (const bad of ["", "QUO-261204-123", "QUO-261204-123-01/..", "../x", "quo-261204-123-01", null, 5]) {
    assert.equal(quotationPrefix(bad), null, String(bad));
  }
});

test("quotationPrefix từ chối khi prefix quotations/ không được phép", () => {
  process.env.ALLOWED_KEY_PREFIXES = "uploads/";
  assert.equal(quotationPrefix(CODE), null);
});

test("xóa mọi object dưới prefix, qua nhiều trang", async () => {
  const client = fakeClient([
    { Contents: [{ Key: `quotations/${CODE}/1/sales/a.png` }, { Key: `quotations/${CODE}/1/sales/b.pdf` }], IsTruncated: true, NextContinuationToken: "t1" },
    { Contents: [{ Key: `quotations/${CODE}/2/sales/c.png` }], IsTruncated: false },
  ]);
  const out = await deleteQuotationObjects(CODE, client);
  assert.deepEqual(out, { bucket: "bkt", prefix: `quotations/${CODE}/`, deleted: 3 });
  const [list1, del1, list2, del2] = client.calls;
  assert.equal(list1.input.Prefix, `quotations/${CODE}/`);
  assert.equal(list1.input.Bucket, "bkt");
  assert.equal(list2.input.ContinuationToken, "t1");
  assert.deepEqual(del1.input.Delete.Objects.map((o) => o.Key), [`quotations/${CODE}/1/sales/a.png`, `quotations/${CODE}/1/sales/b.pdf`]);
  assert.equal(del2.input.Delete.Objects.length, 1);
});

test("không có object thì không gọi DeleteObjects", async () => {
  const client = fakeClient([{ IsTruncated: false }]);
  assert.equal((await deleteQuotationObjects(CODE, client)).deleted, 0);
  assert.equal(client.calls.length, 1);
});

test("DeleteObjects báo lỗi thì ném để Lambda thử lại", async () => {
  const client = fakeClient([{ Contents: [{ Key: `quotations/${CODE}/1/sales/a.png` }] }], [{ Key: "x", Code: "AccessDenied" }]);
  await assert.rejects(deleteQuotationObjects(CODE, client), /DeleteObjects failed/);
});

test("mã sai → ValidationError, không gọi S3", async () => {
  const client = fakeClient([]);
  await assert.rejects(deleteQuotationObjects("../etc", client), { name: "ValidationError" });
  assert.equal(client.calls.length, 0);
});

test("handler: event nội bộ sai mã/action → ok:false, không ném", async () => {
  assert.deepEqual(await handler({ source: "inla.quotation", action: "deleteQuotationObjects", quotationCode: "x" }), {
    ok: false,
    error: "VALIDATION_ERROR",
  });
  assert.deepEqual(await handler({ source: "inla.quotation", action: "other" }), { ok: false, error: "UNKNOWN_ACTION" });
});

test("handler: event có routeKey (API Gateway) không vào nhánh nội bộ", async () => {
  const res = await handler({ routeKey: "POST /internal", source: "inla.quotation", action: "deleteQuotationObjects", quotationCode: CODE });
  assert.equal(res.statusCode, 404);
});
