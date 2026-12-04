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
