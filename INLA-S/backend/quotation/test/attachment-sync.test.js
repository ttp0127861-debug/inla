const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const { salesAttachmentSyncStatements } = require("../src/services/attachments");

const txn = { query: (text, params) => ({ text, params }) };
const run = (desired, existingRows) =>
  salesAttachmentSyncStatements(txn, { code: "QUO-1", lineNumber: 2, desired, existingRows, username: "u@x.vn" });
const d = { fileName: "a.png", mimeType: "image/png", size: 10 };
const key = "quotations/QUO-1/2/sales/a.png";

test("file mới → INSERT với object_key đúng", () => {
  const s = run([d], []);
  assert.equal(s.length, 1);
  assert.match(s[0].text, /^\s*INSERT INTO quotation_attachments/);
  assert.deepEqual(s[0].params, ["QUO-1", 2, "a.png", key, "image/png", 10, "u@x.vn"]);
});

test("row xóa mềm → UPDATE khôi phục", () => {
  const s = run([d], [{ attachment: "a.png", deleted_at: "t", mime_type: "image/png", file_size_bytes: 10 }]);
  assert.equal(s.length, 1);
  assert.match(s[0].text, /deleted_at = NULL/);
  assert.deepEqual(s[0].params, ["QUO-1", 2, "a.png", key, "image/png", 10, "u@x.vn"]);
});

test("row hoạt động đổi size → UPDATE", () => {
  const s = run([d], [{ attachment: "a.png", deleted_at: null, mime_type: "image/png", file_size_bytes: 99 }]);
  assert.equal(s.length, 1);
  assert.match(s[0].text, /uploaded_at = now\(\)/);
  assert.doesNotMatch(s[0].text, /deleted_at/);
  assert.deepEqual(s[0].params, ["QUO-1", 2, "a.png", "image/png", 10, "u@x.vn"]);
});

test("row hoạt động giống hệt → không câu lệnh", () => {
  const s = run([d], [{ attachment: "a.png", deleted_at: null, mime_type: "image/png", file_size_bytes: "10" }]);
  assert.deepEqual(s, []);
});

test("row hoạt động không còn trong desired → xóa mềm", () => {
  const s = run([], [{ attachment: "a.png", deleted_at: null, mime_type: "image/png", file_size_bytes: 10 }]);
  assert.equal(s.length, 1);
  assert.match(s[0].text, /SET deleted_at = now\(\)/);
  assert.deepEqual(s[0].params, ["QUO-1", 2, "a.png"]);
});

test("row xóa mềm không trong desired → bỏ qua", () => {
  assert.deepEqual(run([], [{ attachment: "a.png", deleted_at: "t" }]), []);
});

test("desired undefined → []", () => {
  assert.deepEqual(run(undefined, [{ attachment: "a.png", deleted_at: null }]), []);
});
