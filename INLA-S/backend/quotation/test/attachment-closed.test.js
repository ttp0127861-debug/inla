const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

const state = { queries: 0, writes: 0, existing: null };
db.query = async (text) => {
  state.queries += 1;
  if (/count\(\*\)/.test(text)) return { rows: [{ n: 0 }] };
  if (/FROM quotation_attachments/.test(text)) return { rows: state.existing ? [state.existing] : [] };
  return { rows: [{ 1: 1 }] };
};
db.runWithRequestContext = async (_e, fn) => {
  const stmts = fn({ query: (text, params) => ({ text, params }) });
  state.writes += stmts.length;
  return [{ rows: [{ attachment: "a.png", section: "sales", line_number: 1, object_key: "k" }] }];
};
const { confirmUpload, softDeleteAttachment } = require("../src/services/attachments");

const CODE = "QUO-251122-001-001";
const principal = (username, role) => ({ __principal: { username, role, groups: [role] } });
const bodyFor = (section) => ({
  storageKey: `quotations/${CODE}/1/${section}/a.png`,
  lineNumber: 1,
  section,
  fileName: "a.png",
  mimeType: "image/png",
  size: 5,
});
const rowFor = (status) => ({ quotation_code: CODE, workflow_status: status, current_cycle_id: "c", sales_owner_username: "u@x.vn" });

test.beforeEach(() => {
  state.queries = 0;
  state.writes = 0;
  state.existing = null;
});

for (const status of ["approved", "rejected", "cancelled"]) {
  test(`confirmUpload: 409, không truy vấn/ghi DB khi báo giá ${status}`, async () => {
    const res = await confirmUpload(principal("s@x.vn", "SALES"), rowFor(status), bodyFor("sales"));
    assert.equal(res.statusCode, 409);
    assert.equal(state.queries, 0);
    assert.equal(state.writes, 0);
  });

  test(`softDeleteAttachment: 409, không ghi deleted_at khi báo giá ${status}`, async () => {
    state.existing = { uploaded_by: "s@x.vn" };
    const res = await softDeleteAttachment(principal("s@x.vn", "SALES"), rowFor(status), "1:sales:a.png");
    assert.equal(res.statusCode, 409);
    assert.equal(state.queries, 0);
    assert.equal(state.writes, 0);
  });
}

for (const [status, section, role] of [
  ["draft", "sales", "SALES"],
  ["qa_rnd_review", "rnd", "R&D"],
]) {
  test(`confirmUpload: vẫn tạo mới khi ${status}, section ${section}, role ${role}`, async () => {
    const res = await confirmUpload(principal("u@x.vn", role), rowFor(status), bodyFor(section));
    assert.equal(res.statusCode, undefined);
    assert.ok(res.attachment);
    assert.equal(state.writes, 1);
  });

  test(`softDeleteAttachment: vẫn xóa được khi ${status}, section ${section}, role ${role}`, async () => {
    state.existing = { uploaded_by: "u@x.vn" };
    const res = await softDeleteAttachment(principal("u@x.vn", role), rowFor(status), `1:${section}:a.png`);
    assert.deepEqual(res, { ok: true });
    assert.equal(state.writes, 1);
  });
}

// QUO-06: QA không còn upload file. Section `qa` → 403 với mọi role, không ghi.
for (const role of ["QA", "R&D", "SALES", "EXECUTOR", "ADMIN"]) {
  test(`confirmUpload: section qa → 403 cho ${role}`, async () => {
    state.writes = 0;
    const res = await confirmUpload(principal("u@x.vn", role), rowFor("qa_rnd_review"), bodyFor("qa"));
    assert.equal(res.statusCode, 403);
    assert.equal(state.writes, 0);
  });
}
