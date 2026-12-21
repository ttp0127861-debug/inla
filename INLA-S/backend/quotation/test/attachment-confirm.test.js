const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const db = require("inla-s-db");

const calls = { count: null, upsert: null };
let liveCount = 4;
let lineExists = true;
db.query = async (text, params) => {
  if (/count\(\*\)/.test(text)) {
    calls.count = { text, params };
    return { rows: [{ n: liveCount }] };
  }
  return { rows: lineExists ? [{ 1: 1 }] : [] };
};
db.runWithRequestContext = async (_e, fn) => {
  const stmts = fn({ query: (text, params) => ({ text, params }) });
  calls.upsert = stmts[0];
  return [{ rows: [{ attachment: "a.png", section: "sales", line_number: 1, object_key: stmts[0].params[4] }] }];
};
const { confirmUpload } = require("../src/services/attachments");

const event = { __principal: { username: "s@x.vn", role: "SALES", groups: ["SALES"] } };
const row = { quotation_code: "QUO-1", current_cycle_id: "c", workflow_status: "draft", sales_owner_username: "s@x.vn" };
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

const rndEvent = (role) => ({ __principal: { username: `${role}@x.vn`, role, groups: [role] } });
const rndBody = { ...body, storageKey: "quotations/QUO-1/1/rnd/a.png", section: "rnd" };
const rndRow = (workflow_status) => ({ ...row, workflow_status });

test("rnd (QUO-07): tối đa 10 file mỗi SKU — 9 file khác tên → được, 10 → 409", async () => {
  liveCount = 9;
  const ok = await confirmUpload(rndEvent("R&D"), rndRow("qa_rnd_review"), rndBody);
  assert.ok(ok.attachment);
  liveCount = 10;
  const full = await confirmUpload(rndEvent("R&D"), rndRow("qa_rnd_review"), rndBody);
  assert.equal(full.statusCode, 409);
  assert.match(full.body, /Maximum 10 attachments/);
});

test("rnd: role khác R&D confirm → 403", async () => {
  liveCount = 0;
  for (const role of ["QA", "SALES", "EXECUTOR", "ADMIN", "DIRECTOR"]) {
    const r = await confirmUpload(rndEvent(role), rndRow("qa_rnd_review"), rndBody);
    assert.equal(r.statusCode, 403, role);
  }
});

test("rnd: R&D confirm ngoài qa_rnd_review → 409", async () => {
  liveCount = 0;
  for (const status of ["executor_consolidation"]) {
    const r = await confirmUpload(rndEvent("R&D"), rndRow(status), rndBody);
    assert.equal(r.statusCode, 409, status);
  }
});

test("sales vẫn tối đa 5 file", async () => {
  liveCount = 5;
  const r = await confirmUpload(event, row, body);
  assert.equal(r.statusCode, 409);
  assert.match(r.body, /Maximum 5 attachments/);
});

const { softDeleteAttachment } = require("../src/services/attachments");

test("rnd: xóa file R&D — role khác R&D → 403, R&D ngoài qa_rnd_review → 409", async () => {
  const id = "1:rnd:a.png";
  for (const role of ["QA", "SALES", "EXECUTOR"]) {
    const r = await softDeleteAttachment(rndEvent(role), rndRow("qa_rnd_review"), id);
    assert.equal(r.statusCode, 403, role);
  }
  const closed = await softDeleteAttachment(rndEvent("R&D"), rndRow("executor_consolidation"), id);
  assert.equal(closed.statusCode, 409);
});

test("chỉ sales/rnd/executor_consolidation có tệp: confirm section qa → 403 với mọi role", async () => {
  liveCount = 0;
  for (const section of ["qa"]) {
    const b = { ...body, storageKey: `quotations/QUO-1/1/${section}/a.png`, section };
    for (const role of ["EXECUTOR", "QA", "SALES", "R&D", "ADMIN", "DIRECTOR", "ACCOUNTING"]) {
      const r = await confirmUpload(rndEvent(role), rndRow("executor_consolidation"), b);
      assert.equal(r.statusCode, 403, `${role} ${section}`);
    }
  }
});

test("xóa tệp section qa → 403; tệp sales chỉ SALES khi còn nháp", async () => {
  const { softDeleteAttachment } = require("../src/services/attachments");
  for (const section of ["qa"]) {
    const r = await softDeleteAttachment(rndEvent("EXECUTOR"), rndRow("executor_consolidation"), `1:${section}:a.png`);
    assert.equal(r.statusCode, 403, section);
  }
  const notSales = await softDeleteAttachment(rndEvent("EXECUTOR"), rndRow("draft"), "1:sales:a.png");
  assert.equal(notSales.statusCode, 403);
  const submitted = await softDeleteAttachment(event, rndRow("qa_rnd_review"), "1:sales:a.png");
  assert.equal(submitted.statusCode, 409);
});

const exBody = { ...body, storageKey: "quotations/QUO-1/1/executor_consolidation/a.png", section: "executor_consolidation" };

test("executor_consolidation (QUO-08): EXECUTOR tối đa 3 file mỗi SKU — 2 file khác tên → được, 3 → 409", async () => {
  liveCount = 2;
  const ok = await confirmUpload(rndEvent("EXECUTOR"), rndRow("executor_consolidation"), exBody);
  assert.ok(ok.attachment);
  liveCount = 3;
  const full = await confirmUpload(rndEvent("EXECUTOR"), rndRow("executor_consolidation"), exBody);
  assert.equal(full.statusCode, 409);
  assert.match(full.body, /Maximum 3 attachments/);
});

test("executor_consolidation: role khác EXECUTOR → 403; EXECUTOR ngoài executor_consolidation → 409", async () => {
  liveCount = 0;
  for (const role of ["QA", "SALES", "R&D", "ADMIN"]) {
    const r = await confirmUpload(rndEvent(role), rndRow("executor_consolidation"), exBody);
    assert.equal(r.statusCode, 403, role);
  }
  const early = await confirmUpload(rndEvent("EXECUTOR"), rndRow("qa_rnd_review"), exBody);
  assert.equal(early.statusCode, 409);
  const closed = await confirmUpload(rndEvent("EXECUTOR"), rndRow("approved"), exBody);
  assert.equal(closed.statusCode, 409);
});

test("executor_consolidation: xóa — role khác EXECUTOR → 403, EXECUTOR ngoài executor_consolidation → 409", async () => {
  const id = "1:executor_consolidation:a.png";
  for (const role of ["QA", "SALES", "R&D"]) {
    const r = await softDeleteAttachment(rndEvent(role), rndRow("executor_consolidation"), id);
    assert.equal(r.statusCode, 403, role);
  }
  const early = await softDeleteAttachment(rndEvent("EXECUTOR"), rndRow("qa_rnd_review"), id);
  assert.equal(early.statusCode, 409);
});

test("confirm section executor_consolidation hợp lệ", () => {
  const { parseConfirmAttachment } = require("../src/services/validation");
  assert.equal(parseConfirmAttachment(exBody).section, "executor_consolidation");
});

// RND-D4 (chuyển từ IT it/tests/rnd/d-files-complete.spec.ts): luật loại tệp, dung lượng, dòng và storageKey cho section rnd → 400.
test("RND-D4 luật loại tệp và dung lượng cho section rnd → 400 (.exe, MIME lệch đuôi, > 50 MB); đúng 50 MB nhận", () => {
  const { parseConfirmAttachment } = require("../src/services/validation");
  const MB = 1024 * 1024;
  const rnd = (fileName, mimeType, size) => ({
    ...rndBody,
    fileName,
    mimeType,
    size,
    storageKey: `quotations/QUO-1/1/rnd/${fileName}`,
  });
  assert.throws(() => parseConfirmAttachment(rnd("d4.exe", "application/x-msdownload", 100)), { name: "ValidationError" }, ".exe");
  assert.throws(() => parseConfirmAttachment(rnd("d4.pdf", "image/png", 100)), { name: "ValidationError" }, "MIME lệch đuôi");
  assert.throws(() => parseConfirmAttachment(rnd("d4-big.pdf", "application/pdf", 50 * MB + 1)), { name: "ValidationError" }, "> 50 MB");
  assert.equal(parseConfirmAttachment(rnd("d4-max.pdf", "application/pdf", 50 * MB)).size, 50 * MB, "đúng 50 MB");
});

test("RND-D4 dòng không có trên báo giá → 400; storageKey lệch dòng → 400, không ghi", async () => {
  liveCount = 0;
  lineExists = false;
  calls.upsert = null;
  try {
    const noLine = await confirmUpload(rndEvent("R&D"), rndRow("qa_rnd_review"), { ...rndBody, lineNumber: 99, storageKey: "quotations/QUO-1/99/rnd/a.png" });
    assert.equal(noLine.statusCode, 400);
    assert.match(noLine.body, /lineNumber is not on this quotation/);
  } finally {
    lineExists = true;
  }
  const wrongKey = await confirmUpload(rndEvent("R&D"), rndRow("qa_rnd_review"), { ...rndBody, storageKey: "quotations/QUO-1/6/rnd/a.png" });
  assert.equal(wrongKey.statusCode, 400);
  assert.match(wrongKey.body, /storageKey does not match/);
  assert.equal(calls.upsert, null);
});

test("sales confirm: báo giá không còn nháp → 409, không ghi đè", async () => {
  const r = await confirmUpload(event, { ...row, workflow_status: "qa_rnd_review" }, body);
  assert.equal(r.statusCode, 409);
});

test("sales confirm: user SALES+QA không phải chủ → 404", async () => {
  const other = { __principal: { username: "b@x.vn", role: "SALES", groups: ["SALES", "QA"] } };
  const r = await confirmUpload(other, row, body);
  assert.equal(r.statusCode, 404);
  const late = await confirmUpload(other, { ...row, workflow_status: "qa_rnd_review" }, body);
  assert.notEqual(late.statusCode, undefined);
});

test("confirm tên tệp chứa «..» được nhận; fileName là «..» hoặc chứa / → 400", async () => {
  liveCount = 0;
  const confirm = (fileName) =>
    confirmUpload(event, row, { ...body, fileName, storageKey: `quotations/QUO-1/1/sales/${fileName}` });
  assert.ok((await confirm("a..pdf")).attachment);
  for (const bad of ["..", ".", "../a.pdf"]) {
    assert.equal((await confirm(bad)).statusCode, 400, bad);
  }
});
