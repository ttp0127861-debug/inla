const { test } = require("node:test");
const assert = require("node:assert/strict");
const { expectedStorageKey } = require("../src/services/attachments");
const { parseConfirmAttachment } = require("../src/services/validation");

test("expectedStorageKey: quotation code path", () => {
  assert.equal(
    expectedStorageKey("QUO-251122-001", 2, "qa", "photo.jpg"),
    "quotations/QUO-251122-001/2/qa/photo.jpg"
  );
});

test("parseConfirmAttachment: requires lineNumber", () => {
  assert.throws(
    () =>
      parseConfirmAttachment({
        fileName: "a.pdf",
        mimeType: "application/pdf",
        section: "sales",
        size: 100,
        storageKey: "quotations/QUO-1/1/sales/a.pdf",
      }),
  );
});