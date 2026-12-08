const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

let seen;
db.query = async (text, params) => {
  seen = { text, params };
  return {
    rows: [
      {
        quotation_code: "QUO-261208-001-01",
        line_number: 2,
        section: "executor_consolidation",
        attachment: "bao-gia.pdf",
        object_key: "quotations/QUO-261208-001-01/2/executor_consolidation/bao-gia.pdf",
        mime_type: "application/pdf",
        file_size_bytes: "10",
        uploaded_by: "ex@b.vn",
        uploaded_at: new Date("2026-12-08T00:00:00Z"),
      },
    ],
  };
};
const { loadLineItemExecutorAttachments } = require("../src/services/lineItemExecutor");

test("GET …/executor: attachments = tệp executor_consolidation đang sống của SKU", async () => {
  const files = await loadLineItemExecutorAttachments("QUO-261208-001-01", 2);
  assert.match(seen.text, /section = 'executor_consolidation'::attachment_section_enum AND deleted_at IS NULL/);
  assert.deepEqual(seen.params, ["QUO-261208-001-01", 2]);
  assert.equal(files.length, 1);
  assert.equal(files[0].id, "2:executor_consolidation:bao-gia.pdf");
  assert.equal(files[0].section, "executor_consolidation");
  assert.equal(files[0].fileName, "bao-gia.pdf");
});
