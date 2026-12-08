const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./stub-external");
const db = require("inla-s-db");

let seen;
db.query = async (text, params) => {
  seen = { text, params };
  return {
    rows: [
      { quotation_code: "QUO-261208-001-01", line_number: 1, section: "sales", attachment: "ban-ve.pdf", object_key: "quotations/QUO-261208-001-01/1/sales/ban-ve.pdf", mime_type: "application/pdf", file_size_bytes: "10", uploaded_by: "s@b.vn", uploaded_at: new Date("2026-12-08T00:00:00Z") },
      { quotation_code: "QUO-261208-001-01", line_number: 1, section: "executor_consolidation", attachment: "gia.pdf", object_key: "quotations/QUO-261208-001-01/1/executor_consolidation/gia.pdf", mime_type: "application/pdf", file_size_bytes: "20", uploaded_by: "e@b.vn", uploaded_at: new Date("2026-12-08T01:00:00Z") },
    ],
  };
};
const { listQuotationAttachments, LIST_SECTION_ORDER } = require("../src/services/attachments");

test("QUO-11 list: chỉ tệp đang sống của section có tệp, theo dòng → section → mới nhất", async () => {
  const out = await listQuotationAttachments("QUO-261208-001-01");
  assert.match(seen.text, /deleted_at IS NULL/);
  assert.match(seen.text, /section::text = ANY\(\$2::text\[\]\)/);
  assert.match(seen.text, /ORDER BY line_number,\s+array_position\(\$2::text\[\], section::text\),\s+uploaded_at DESC/);
  assert.deepEqual(seen.params, ["QUO-261208-001-01", ["sales", "rnd", "executor_consolidation"]]);
  assert.deepEqual(LIST_SECTION_ORDER, ["sales", "rnd", "executor_consolidation"]);
  assert.deepEqual(
    out.attachments.map((a) => [a.id, a.storageKey, a.fileSizeBytes]),
    [
      ["1:sales:ban-ve.pdf", "quotations/QUO-261208-001-01/1/sales/ban-ve.pdf", 10],
      ["1:executor_consolidation:gia.pdf", "quotations/QUO-261208-001-01/1/executor_consolidation/gia.pdf", 20],
    ]
  );
});

test("route GET /quotations/{code}/attachments có trong bảng route và terraform", () => {
  const src = fs.readFileSync(require.resolve("../src/index.js"), "utf8");
  assert.match(src, /"GET \/quotations\/\{code\}\/attachments"\) return attachments\.list/);
  const tf = fs.readFileSync(require.resolve("../../../terraform/api/main.tf"), "utf8");
  assert.match(tf, /list_attachments\s+= "GET \/quotations\/\{code\}\/attachments"/);
});
