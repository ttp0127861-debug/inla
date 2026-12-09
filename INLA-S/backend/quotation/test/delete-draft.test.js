const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const CODE = "QUO-261204-123-01";
let txResults;
let txTexts;
let cleanupCalls;

require("./stub-external");
Object.assign(require("inla-s-db"), {
  runWithRequestContext: async (_event, fn) => {
    txTexts = [];
    fn({ query: (text, params) => (txTexts.push({ text, params }), { text }) });
    return txResults;
  },
});
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "./storageCleanup") {
    return { requestQuotationObjectsCleanup: async (code) => (cleanupCalls.push(code), true) };
  }
  return original.apply(this, arguments);
};
const { hardDeleteDraftQuotation } = require("../src/services/deleteDraft");
Module.prototype.require = original;

const { requestQuotationObjectsCleanup } = require("../src/services/storageCleanup");

test.beforeEach(() => {
  cleanupCalls = [];
  txTexts = null;
});

test("nháp → xóa trong một transaction, rồi nhờ Lambda s3 dọn file", async () => {
  txResults = [{ rows: [{ quotation_code: CODE }] }];
  const result = await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "draft" });
  assert.equal(result, null);
  assert.deepEqual(cleanupCalls, [CODE]);
  const last = txTexts[txTexts.length - 1];
  assert.match(last.text, /DELETE FROM quotations/);
  assert.match(last.text, /workflow_status = 'draft'/);
  assert.ok(txTexts.every((q) => q.params[0] === CODE));
  assert.ok(txTexts.some((q) => /DELETE FROM quotation_attachments/.test(q.text)));
});

test("không phải nháp → 409, không chạm DB, không dọn file", async () => {
  const result = await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "submitted" });
  assert.equal(result.statusCode, 409);
  assert.equal(txTexts, null);
  assert.deepEqual(cleanupCalls, []);
});

test("DELETE không trả dòng (đã đổi trạng thái giữa chừng) → 409, không dọn file", async () => {
  txResults = [{ rows: [] }];
  const result = await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "draft" });
  assert.equal(result.statusCode, 409);
  assert.deepEqual(cleanupCalls, []);
});

test.describe("requestQuotationObjectsCleanup", () => {
  const saved = process.env.S3_LAMBDA_NAME;
  test.afterEach(() => {
    if (saved === undefined) delete process.env.S3_LAMBDA_NAME;
    else process.env.S3_LAMBDA_NAME = saved;
  });

  test("gọi Lambda s3 bất đồng bộ với event nội bộ", async () => {
    process.env.S3_LAMBDA_NAME = "inla-s-dev-s3";
    const sent = [];
    const ok = await requestQuotationObjectsCleanup(CODE, { send: async (cmd) => sent.push(cmd.input) });
    assert.equal(ok, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].FunctionName, "inla-s-dev-s3");
    assert.equal(sent[0].InvocationType, "Event");
    assert.deepEqual(JSON.parse(Buffer.from(sent[0].Payload).toString()), {
      source: "inla.quotation",
      action: "deleteQuotationObjects",
      quotationCode: CODE,
    });
  });

  test("invoke lỗi → false, không ném", async () => {
    process.env.S3_LAMBDA_NAME = "inla-s-dev-s3";
    const ok = await requestQuotationObjectsCleanup(CODE, {
      send: async () => {
        throw new Error("AccessDenied");
      },
    });
    assert.equal(ok, false);
  });

  test("thiếu S3_LAMBDA_NAME → false, không gọi", async () => {
    delete process.env.S3_LAMBDA_NAME;
    let called = false;
    const ok = await requestQuotationObjectsCleanup(CODE, { send: async () => (called = true) });
    assert.equal(ok, false);
    assert.equal(called, false);
  });
});

test("xóa nháp không chạm 4 bảng đã drop ở 041; mọi bảng có trong SCHEMA.md", async () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const schema = fs.readFileSync(path.join(__dirname, "../../db/SCHEMA.md"), "utf8");
  txResults = [{ rows: [{ quotation_code: CODE }] }];
  await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "draft" });
  const tables = txTexts.map((q) => /(?:FROM|UPDATE)\s+([a-z_]+)/.exec(q.text)[1]);
  for (const t of tables) {
    assert.doesNotMatch(t, /^quotation_line_sales_(product|technical|manufactural|package)_spec$/);
    assert.ok(schema.includes(`\`${t}\``), `${t} not in SCHEMA.md`);
  }
  assert.ok(tables.includes("quotation_line_items_sales"));
  assert.ok(tables.indexOf("quotation_line_items_sales") < tables.indexOf("quotation_line_items"));
});

test("xóa nháp: mọi bảng có FK tới quotation_line_items bị xóa trước quotation_line_items", async () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const dir = path.join(__dirname, "../../db/migrations");
  const children = new Set();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    // Đọc theo thứ tự dòng: một migration có thể DROP rồi CREATE lại cùng bảng.
    let table = null;
    for (const line of sql.split(/\r?\n/)) {
      const drop = /DROP TABLE (?:IF EXISTS )?public\.([a-z_]+)/.exec(line);
      if (drop) children.delete(drop[1]);
      // Câu lệnh mới bắt đầu ở cột 0; chỉ CREATE/ALTER TABLE mới đặt bảng hiện tại.
      if (/^[A-Z]/.test(line)) {
        const t = /^(?:CREATE|ALTER) TABLE (?:IF (?:NOT )?EXISTS )?public\.([a-z_]+)/.exec(line);
        table = t ? t[1] : null;
      }
      const rename = /RENAME TO ([a-z_]+)/.exec(line);
      if (rename && table && children.delete(table)) children.add(rename[1]);
      if (table && /REFERENCES public\.quotation_line_items \(quotation_code, line_number\)/.test(line)) {
        children.add(table);
      }
    }
  }
  assert.ok(children.has("quotation_attachments"));
  assert.ok(children.has("quotation_line_items_rnd_print_plates"));
  txResults = [{ rows: [{ quotation_code: CODE }] }];
  await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "draft" });
  const order = txTexts.map((q) => /(?:FROM|UPDATE)\s+([a-z_]+)/.exec(q.text)[1]);
  const header = order.indexOf("quotation_line_items");
  for (const t of children) {
    assert.ok(order.includes(t), `${t} không được xóa`);
    assert.ok(order.indexOf(t) < header, `${t} phải xóa trước quotation_line_items`);
  }
});

test("nháp gửi lại (re_submit) → 409, không chạm DB, không dọn file (chỉ Hủy)", async () => {
  const result = await hardDeleteDraftQuotation({}, { quotation_code: CODE, workflow_status: "draft", cycle_type: "re_submit" });
  assert.equal(result.statusCode, 409);
  assert.match(JSON.parse(result.body).error.message, /cancel/);
  assert.equal(txTexts, null);
  assert.deepEqual(cleanupCalls, []);
});
