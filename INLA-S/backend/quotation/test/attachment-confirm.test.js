const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

const calls = { count: null, upsert: null };
let liveCount = 4;
db.query = async (text, params) => {
  if (/count\(\*\)/.test(text)) {
    calls.count = { text, params };
    return { rows: [{ n: liveCount }] };
  }
  return { rows: [{ 1: 1 }] };
};
db.runWithRequestContext = async (_e, fn) => {
  const stmts = fn({ query: (text, params) => ({ text, params }) });
  calls.upsert = stmts[0];
  return [{ rows: [{ attachment: "a.png", section: "sales", line_number: 1, object_key: stmts[0].params[4] }] }];
};
const { confirmUpload } = require("../src/services/attachments");

const event = { __principal: { username: "s@x.vn", role: "SALES", groups: ["SALES"] } };
const row = { quotation_code: "QUO-1", current_cycle_id: "c" };
const body = {
  storageKey: "quotations/QUO-1/1/sales/a.png",
  lineNumber: 1,
  section: "sales",
  fileName: "a.png",
  mimeType: "image/png",
  size: 5,
};

test("confirm upsert: ghi đè/khôi phục cùng tên, không INSERT thuần", async () => {
  const r = await confirmUpload(event, row, body);
  assert.ok(r.attachment);
  assert.match(calls.upsert.text, /ON CONFLICT \(quotation_code, line_number, section, attachment\) DO UPDATE/);
  assert.match(calls.upsert.text, /deleted_at = NULL/);
});

test("đếm giới hạn loại trừ file cùng tên", async () => {
  assert.match(calls.count.text, /attachment <> \$4/);
  assert.equal(calls.count.params[3], "a.png");
});

test("đủ 5 file khác tên → 409", async () => {
  liveCount = 5;
  const r = await confirmUpload(event, row, body);
  assert.equal(r.statusCode, 409);
});
