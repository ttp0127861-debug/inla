const test = require("node:test");
const assert = require("node:assert/strict");

/*
 * Clone chép file đính kèm (user decision 2026-12-18): `cloneAttachments.js`.
 * Oracle: openapi `POST /quotations/{code}/clone`: file của bước nào đi theo bước đó; chỉ file đang sống; S3 lỗi → 500,
 * không ghi DB. DB và Lambda giả; câu SQL thật (FK, enum, bigint) thuộc IT.
 */

const SOURCE = "QUO-261201-123-004";
const TARGET = "QUO-261218-123-001";
const ACTOR = "admin@example.com";

const state = {};
function reset() {
  Object.assign(state, { queries: [], rows: [], invokes: [], invokeResult: undefined, invokeError: undefined });
}
reset();

require("./stub-external");
Object.assign(require("inla-s-db"), {
  async query(text, params) {
    state.queries.push({ text, params });
    return { rows: state.rows };
  },
});
const { LambdaClient } = require("@aws-sdk/client-lambda");
LambdaClient.prototype.send = async function send(command) {
  state.invokes.push(command.input);
  if (state.invokeError) throw state.invokeError;
  return state.invokeResult ?? { Payload: Buffer.from(JSON.stringify({ ok: true, copied: state.rows.length })) };
};
const {
  ATTACHMENT_SECTIONS_BY_STEP,
  SALES_DRAFT_SECTIONS,
  listAttachmentsToCopy,
  copyAttachmentObjects,
  attachmentInsertStatement,
  runLoggingOrphans,
  targetObjectKey,
} = require("../src/services/cloneAttachments");

const row = (line_number, section, attachment, extra = {}) => ({
  line_number,
  section,
  attachment,
  mime_type: "application/pdf",
  file_size_bytes: "1024",
  ...extra,
});
const errorOf = (res) => JSON.parse(res.body).error;
const payloadOf = (invoke) => JSON.parse(Buffer.from(invoke.Payload).toString("utf8"));

test.beforeEach(() => {
  reset();
  process.env.S3_LAMBDA_NAME = "inla-s3";
});
test.afterEach(() => {
  delete process.env.S3_LAMBDA_NAME;
});

// ——— file của bước nào đi theo bước đó ———

test("section theo bước: sales_draft, sales_submitted → sales; qa_rnd → + rnd; executor → + executor_consolidation (QA không có file)", () => {
  assert.deepEqual(ATTACHMENT_SECTIONS_BY_STEP, {
    sales_draft: ["sales"],
    sales_submitted: ["sales"],
    qa_rnd: ["sales", "rnd"],
    executor: ["sales", "rnd", "executor_consolidation"],
  });
  assert.deepEqual(SALES_DRAFT_SECTIONS, ["sales"]);
  for (const sections of Object.values(ATTACHMENT_SECTIONS_BY_STEP)) assert.ok(!sections.includes("qa"));
});

// ——— listAttachmentsToCopy ———

test("chỉ lấy file đang sống (deleted_at IS NULL) của nguồn, đúng section yêu cầu, theo thứ tự ổn định", async () => {
  state.rows = [row(1, "sales", "a.pdf")];
  const out = await listAttachmentsToCopy(SOURCE, ["sales", "rnd"]);
  assert.equal(out, state.rows);
  const { text, params } = state.queries[0];
  assert.match(text, /FROM quotation_attachments/);
  assert.match(text, /deleted_at IS NULL/);
  assert.match(text, /section::text = ANY\(\$2::text\[\]\)/);
  assert.match(text, /ORDER BY line_number, section::text, attachment/);
  assert.deepEqual(params, [SOURCE, ["sales", "rnd"]]);
});

// ——— copyAttachmentObjects ———

test("nguồn không có file → không gọi Lambda s3, trả danh sách rỗng (kể cả khi thiếu S3_LAMBDA_NAME)", async () => {
  delete process.env.S3_LAMBDA_NAME;
  const out = await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales"] });
  assert.deepEqual(out, { files: [] });
  assert.equal(state.invokes.length, 0);
});

test("có file → gọi Lambda s3 đồng bộ action copyQuotationObjects với mã nguồn, mã đích, danh sách (dòng, section, tên)", async () => {
  state.rows = [row(1, "sales", "a.pdf"), row(2, "rnd", "b b.png")];
  const out = await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales", "rnd"] });
  assert.deepEqual(out, { files: state.rows });
  assert.equal(state.invokes.length, 1);
  assert.equal(state.invokes[0].FunctionName, "inla-s3");
  assert.equal(state.invokes[0].InvocationType, "RequestResponse");
  assert.deepEqual(payloadOf(state.invokes[0]), {
    source: "inla.quotation",
    action: "copyQuotationObjects",
    sourceCode: SOURCE,
    targetCode: TARGET,
    files: [
      { lineNumber: 1, section: "sales", fileName: "a.pdf" },
      { lineNumber: 2, section: "rnd", fileName: "b b.png" },
    ],
  });
});

test("tên Lambda s3 được cắt khoảng trắng", async () => {
  process.env.S3_LAMBDA_NAME = "  inla-s3  ";
  state.rows = [row(1, "sales", "a.pdf")];
  await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales"] });
  assert.equal(state.invokes[0].FunctionName, "inla-s3");
});

const INFRA_FAILURES = [
  ["thiếu S3_LAMBDA_NAME", () => delete process.env.S3_LAMBDA_NAME, false],
  ["S3_LAMBDA_NAME chỉ có khoảng trắng", () => (process.env.S3_LAMBDA_NAME = "  "), false],
  ["Lambda invoke ném lỗi", () => (state.invokeError = new Error("throttled")), true],
  ["Lambda trả FunctionError", () => (state.invokeResult = { FunctionError: "Unhandled", Payload: Buffer.from("{}") }), true],
  ["payload rỗng", () => (state.invokeResult = { Payload: Buffer.from("") }), true],
  ["không có Payload", () => (state.invokeResult = {}), true],
  ["payload không phải JSON", () => (state.invokeResult = { Payload: Buffer.from("<html>") }), true],
  ["ok: false (VALIDATION_ERROR)", () => (state.invokeResult = { Payload: Buffer.from('{"ok":false,"error":"VALIDATION_ERROR"}') }), true],
  ["ok: true nhưng copied ít hơn số file", () => (state.invokeResult = { Payload: Buffer.from('{"ok":true,"copied":1}') }), true],
];
for (const [label, arrange, invoked] of INFRA_FAILURES) {
  test(`${label} → 500 INTERNAL_ERROR, thông báo chung, không lộ chi tiết hạ tầng`, async () => {
    state.rows = [row(1, "sales", "a.pdf"), row(2, "sales", "b.pdf")];
    arrange();
    const log = console.error;
    console.error = () => {};
    try {
      const res = await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales"] });
      assert.equal(res.statusCode, 500);
      assert.equal(errorOf(res).code, "INTERNAL_ERROR");
      assert.equal(errorOf(res).message, "Không sao chép được file đính kèm. Vui lòng thử lại sau.");
      assert.equal(state.invokes.length, invoked ? 1 : 0);
    } finally {
      console.error = log;
    }
  });
}

test("s3 báo thiếu object nguồn → chỉ giữ file đã chép, trả missing", async () => {
  state.rows = [row(1, "sales", "a.pdf"), row(2, "sales", "b.pdf"), row(3, "rnd", "c.png")];
  const missing = [{ lineNumber: 2, section: "sales", fileName: "b.pdf" }];
  state.invokeResult = { Payload: Buffer.from(JSON.stringify({ ok: true, copied: 2, missing })) };
  const out = await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales", "rnd"] });
  assert.deepEqual(out, { files: [state.rows[0], state.rows[2]], missing });
});

test("missing không khớp file nào đã yêu cầu → 500", async () => {
  state.rows = [row(1, "sales", "a.pdf"), row(2, "sales", "b.pdf")];
  const missing = [{ lineNumber: 9, section: "sales", fileName: "x.pdf" }];
  state.invokeResult = { Payload: Buffer.from(JSON.stringify({ ok: true, copied: 1, missing })) };
  const log = console.error;
  console.error = () => {};
  try {
    const res = await copyAttachmentObjects({ sourceCode: SOURCE, targetCode: TARGET, sections: ["sales"] });
    assert.equal(res.statusCode, 500);
  } finally {
    console.error = log;
  }
});

// ——— attachmentInsertStatement ———

test("ghi dòng quotation_attachments từ đúng danh sách đã chép (unnest), key theo mã mới, uploaded_by = người clone", () => {
  const calls = [];
  const txn = { query: (text, params) => (calls.push({ text, params }), calls[calls.length - 1]) };
  const files = [row(1, "sales", "a.pdf"), row(3, "rnd", "b.png", { mime_type: null, file_size_bytes: "7" })];
  const stmt = attachmentInsertStatement(txn, { targetCode: TARGET, actor: ACTOR, files });
  assert.equal(calls.length, 1);
  assert.equal(stmt, calls[0]);
  assert.match(stmt.text, /^INSERT INTO quotation_attachments \(/);
  assert.match(stmt.text, /FROM unnest\(\$3::int\[\], \$4::text\[\], \$5::text\[\], \$6::text\[\], \$7::text\[\], \$8::bigint\[\]\)/);
  assert.match(stmt.text, /t\.section::attachment_section_enum/);
  assert.doesNotMatch(stmt.text, /FROM quotation_attachments/, "không SELECT lại từ nguồn");
  assert.deepEqual(stmt.params, [
    TARGET,
    ACTOR,
    [1, 3],
    ["sales", "rnd"],
    ["a.pdf", "b.png"],
    [`quotations/${TARGET}/1/sales/a.pdf`, `quotations/${TARGET}/3/rnd/b.png`],
    ["application/pdf", null],
    ["1024", "7"],
  ]);
});

test("mỗi placeholder $1..$8 đều có tham số tương ứng (không thừa, không thiếu)", () => {
  const txn = { query: (text, params) => ({ text, params }) };
  const stmt = attachmentInsertStatement(txn, { targetCode: TARGET, actor: ACTOR, files: [row(1, "sales", "a.pdf")] });
  const used = new Set([...stmt.text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  assert.deepEqual([...used].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(stmt.params.length, 8);
});

test("targetObjectKey khớp mẫu quotations/{mã}/{dòng}/{section}/{tên file} mà upload kiểm", () => {
  assert.equal(
    targetObjectKey(TARGET, row(5, "executor_consolidation", "báo giá.pdf")),
    `quotations/${TARGET}/5/executor_consolidation/báo giá.pdf`
  );
});

// ——— DB lỗi sau khi S3 đã chép ———

function captureErrors(fn) {
  const logs = [];
  const log = console.error;
  console.error = (line) => logs.push(JSON.parse(line));
  return fn(logs).finally(() => {
    console.error = log;
  });
}

test("DB lỗi sau khi đã chép file → log mã báo giá mới + số object mồ côi, rồi ném lại lỗi gốc", async () => {
  const boom = new Error("deadlock");
  await captureErrors(async (logs) => {
    await assert.rejects(
      runLoggingOrphans({ files: [row(1, "sales", "a.pdf"), row(2, "rnd", "b.pdf")], targetCode: TARGET }, async () => {
        throw boom;
      }),
      (e) => e === boom
    );
    assert.equal(logs.length, 1);
    assert.equal(logs[0].targetCode, TARGET);
    assert.equal(logs[0].objects, 2);
    assert.equal(logs[0].error, "deadlock");
  });
});

test("DB lỗi nhưng không có file nào đã chép → không log, vẫn ném lỗi gốc", async () => {
  await captureErrors(async (logs) => {
    await assert.rejects(
      runLoggingOrphans({ files: [], targetCode: TARGET }, async () => {
        throw new Error("deadlock");
      }),
      /deadlock/
    );
    assert.equal(logs.length, 0);
  });
});

test("DB thành công → trả kết quả của việc ghi, không log", async () => {
  await captureErrors(async (logs) => {
    assert.equal(await runLoggingOrphans({ files: [row(1, "sales", "a.pdf")], targetCode: TARGET }, async () => 42), 42);
    assert.equal(logs.length, 0);
  });
});

// ——— khớp schema ———

test("cột của câu INSERT quotation_attachments đều có trong SCHEMA.md mục 4.15 (nguồn chuẩn của schema)", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const schema = fs.readFileSync(path.join(__dirname, "../../db/SCHEMA.md"), "utf8");
  const section = schema.slice(schema.indexOf("### 4.15 `quotation_attachments`"), schema.indexOf("#### 4.15.1"));
  const txn = { query: (text) => ({ text }) };
  const { text } = attachmentInsertStatement(txn, { targetCode: TARGET, actor: ACTOR, files: [row(1, "sales", "a.pdf")] });
  const columns = /INSERT INTO quotation_attachments \(([^)]*)\)/.exec(text)[1].split(",").map((c) => c.trim());
  assert.equal(columns.length, 8);
  for (const column of columns) assert.ok(section.includes(`| \`${column}\``), `cột ${column} có trong SCHEMA.md`);
  assert.doesNotMatch(columns.join(","), /cycle_id|deleted_at/, "không có cycle_id; file mới không bị xóa mềm");
});
