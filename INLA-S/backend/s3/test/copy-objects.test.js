const test = require("node:test");
const assert = require("node:assert/strict");
const { copyQuotationObjects, planCopies, copySource, MAX_FILES } = require("../src/services/copyObjects");
const internal = require("../src/handlers/internal");

/*
 * Action nội bộ `copyQuotationObjects` (clone báo giá chép file đính kèm).
 * Lambda s3 tự dựng key hai phía; S3 giả ghi lại lệnh, không gọi AWS.
 */

const SRC = "QUO-261201-123-004";
const DST = "QUO-261217-123-001";
const saved = { ...process.env };

test.beforeEach(() => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  delete process.env.ALLOWED_BUCKETS;
});
test.afterEach(() => {
  process.env = { ...saved };
});

const file = (lineNumber, section, fileName) => ({ lineNumber, section, fileName });

/** S3 giả: lệnh Copy thất bại với các khóa đích trong `failTo`; ghi lại mọi lệnh theo tên lớp. */
function fakeClient({ failTo = [] } = {}) {
  const sent = [];
  return {
    sent,
    async send(command) {
      sent.push(command);
      if (command.constructor.name === "CopyObjectCommand" && failTo.includes(command.input.Key)) {
        throw new Error("S3 down");
      }
      return {};
    },
  };
}
const copies = (client) => client.sent.filter((c) => c.constructor.name === "CopyObjectCommand").map((c) => c.input);
const deletes = (client) => client.sent.filter((c) => c.constructor.name === "DeleteObjectsCommand").map((c) => c.input);

test("chép mỗi file sang key của mã mới, cùng bucket, không chép tag", async () => {
  const client = fakeClient();
  const out = await copyQuotationObjects(
    { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a.pdf"), file(3, "rnd", "b.png")] },
    client
  );
  assert.deepEqual(out, { copied: 2, missing: [] });
  assert.deepEqual(
    copies(client).map((c) => [c.Bucket, c.Key, c.CopySource, c.TaggingDirective]),
    [
      ["bkt", `quotations/${DST}/1/sales/a.pdf`, `bkt/quotations/${SRC}/1/sales/a.pdf`, "REPLACE"],
      ["bkt", `quotations/${DST}/3/rnd/b.png`, `bkt/quotations/${SRC}/3/rnd/b.png`, "REPLACE"],
    ]
  );
});

test("CopySource mã hóa từng đoạn: dấu cách, tiếng Việt, ký tự đặc biệt; giữ dấu / giữa các đoạn", () => {
  assert.equal(
    copySource("bkt", `quotations/${SRC}/1/sales/Báo giá #1 (v2).pdf`),
    `bkt/quotations/${SRC}/1/sales/B%C3%A1o%20gi%C3%A1%20%231%20(v2).pdf`
  );
});

test("cả ba section có file đều được chép", async () => {
  const client = fakeClient();
  await copyQuotationObjects(
    {
      sourceCode: SRC,
      targetCode: DST,
      files: [file(1, "sales", "a"), file(1, "rnd", "b"), file(1, "executor_consolidation", "c")],
    },
    client
  );
  assert.equal(copies(client).length, 3);
});

test("nhiều file hơn mức song song vẫn chép đủ", async () => {
  const client = fakeClient();
  const files = Array.from({ length: 20 }, (_, i) => file(i + 1, "sales", `f${i}.pdf`));
  const out = await copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files }, client);
  assert.deepEqual(out, { copied: 20, missing: [] });
});

test("một file lỗi → xóa các bản đã chép của lần gọi, rồi ném lỗi gốc", async () => {
  const client = fakeClient({ failTo: [`quotations/${DST}/2/sales/bad.pdf`] });
  await assert.rejects(
    copyQuotationObjects(
      { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "ok.pdf"), file(2, "sales", "bad.pdf")] },
      client
    ),
    /S3 down/
  );
  const removed = deletes(client);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].Bucket, "bkt");
  assert.deepEqual(removed[0].Delete.Objects, [{ Key: `quotations/${DST}/1/sales/ok.pdf` }]);
});

test("lỗi ngay file đầu → không có gì để dọn, không gọi Delete", async () => {
  const client = fakeClient({ failTo: [`quotations/${DST}/1/sales/a.pdf`] });
  await assert.rejects(
    copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a.pdf")] }, client),
    /S3 down/
  );
  assert.equal(deletes(client).length, 0);
});

test("dọn lỗi chỉ ghi log, vẫn ném lỗi gốc của việc chép", async () => {
  const client = fakeClient({ failTo: [`quotations/${DST}/2/sales/bad.pdf`] });
  const send = client.send.bind(client);
  client.send = async (command) => {
    if (command.constructor.name === "DeleteObjectsCommand") throw new Error("delete denied");
    return send(command);
  };
  const log = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      copyQuotationObjects(
        { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "ok.pdf"), file(2, "sales", "bad.pdf")] },
        client
      ),
      /S3 down/
    );
  } finally {
    console.error = log;
  }
});

/** S3 giả: Copy tới khóa đích `failKey` ném lỗi theo tên / status của AWS SDK. */
function failingClient(failKey, name, httpStatusCode) {
  const client = fakeClient();
  const send = client.send.bind(client);
  client.send = async (command) => {
    await send(command);
    if (command.input.Key === failKey) {
      throw Object.assign(new Error(name), { name, $metadata: { httpStatusCode } });
    }
    return {};
  };
  return client;
}
const THREE = [file(1, "sales", "a.pdf"), file(2, "sales", "mất.pdf"), file(3, "rnd", "c.png")];

test("object nguồn không tồn tại → bỏ qua file đó, vẫn chép file khác, không rollback", async () => {
  const client = failingClient(`quotations/${DST}/2/sales/mất.pdf`, "NoSuchKey", 404);
  const warn = console.warn;
  console.warn = () => {};
  try {
    const out = await copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files: THREE }, client);
    assert.deepEqual(out, { copied: 2, missing: [file(2, "sales", "mất.pdf")] });
    assert.equal(deletes(client).length, 0);
  } finally {
    console.warn = warn;
  }
});

for (const [name, status] of [["AccessDenied", 403], ["NoSuchBucket", 404]]) {
  test(`${name} → vẫn rollback và ném lỗi`, async () => {
    const client = failingClient(`quotations/${DST}/2/sales/mất.pdf`, name, status);
    await assert.rejects(copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files: THREE }, client), { name });
    assert.equal(deletes(client).length, 1);
  });
}

const INVALID = [
  ["mã nguồn sai mẫu", { sourceCode: "QUO-1", targetCode: DST, files: [file(1, "sales", "a")] }],
  ["mã đích sai mẫu", { sourceCode: SRC, targetCode: "x", files: [file(1, "sales", "a")] }],
  ["mã nguồn trùng mã đích", { sourceCode: SRC, targetCode: SRC, files: [file(1, "sales", "a")] }],
  ["files không phải mảng", { sourceCode: SRC, targetCode: DST, files: "a" }],
  ["files rỗng", { sourceCode: SRC, targetCode: DST, files: [] }],
  [
    "files vượt MAX_FILES",
    { sourceCode: SRC, targetCode: DST, files: Array.from({ length: MAX_FILES + 1 }, () => file(1, "sales", "a")) },
  ],
  ["phần tử null", { sourceCode: SRC, targetCode: DST, files: [null] }],
  ["lineNumber 0", { sourceCode: SRC, targetCode: DST, files: [file(0, "sales", "a")] }],
  ["lineNumber không nguyên", { sourceCode: SRC, targetCode: DST, files: [file(1.5, "sales", "a")] }],
  ["lineNumber dạng chuỗi", { sourceCode: SRC, targetCode: DST, files: [file("1", "sales", "a")] }],
  ["section qa (không có file)", { sourceCode: SRC, targetCode: DST, files: [file(1, "qa", "a")] }],
  ["section lạ", { sourceCode: SRC, targetCode: DST, files: [file(1, "print", "a")] }],
  ["section không phải chuỗi", { sourceCode: SRC, targetCode: DST, files: [file(1, 5, "a")] }],
  ["fileName không phải chuỗi", { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", 7)] }],
  ["fileName chứa /", { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "x/y.pdf")] }],
  ["fileName chứa ..", { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "..")] }],
  ["fileName rỗng", { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "")] }],
  ["fileName chứa ký tự điều khiển", { sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a\u0000b")] }],
];
for (const [label, input] of INVALID) {
  test(`từ chối ${label} bằng ValidationError, không gọi S3`, async () => {
    const client = fakeClient();
    await assert.rejects(copyQuotationObjects(input, client), { name: "ValidationError" });
    assert.equal(client.sent.length, 0);
  });
}

test("prefix không nằm trong ALLOWED_KEY_PREFIXES → ValidationError", () => {
  process.env.ALLOWED_KEY_PREFIXES = "other/";
  assert.throws(() => planCopies({ sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a")] }), {
    name: "ValidationError",
  });
});

test("thiếu cấu hình bucket → lỗi cấu hình (không phải ValidationError)", async () => {
  delete process.env.ATTACHMENTS_BUCKET;
  const client = fakeClient();
  await assert.rejects(
    copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a")] }, client),
    (e) => e.name !== "ValidationError" && /not configured/.test(e.message)
  );
  assert.equal(client.sent.length, 0);
});

// ——— nhánh nội bộ ———

test("action copyQuotationObjects chỉ nguồn inla.quotation gọi được; file-generator → UNKNOWN_ACTION", async () => {
  const out = await internal.handle({
    source: internal.SOURCE_FILE_GENERATOR,
    action: "copyQuotationObjects",
    sourceCode: SRC,
    targetCode: DST,
    files: [file(1, "sales", "a")],
  });
  assert.deepEqual(out, { ok: false, error: "UNKNOWN_ACTION" });
});

test("dữ liệu sai qua nhánh nội bộ → { ok: false, error: VALIDATION_ERROR }, không ném", async () => {
  const log = console.error;
  console.error = () => {};
  try {
    const out = await internal.handle({
      source: internal.SOURCE_QUOTATION,
      action: "copyQuotationObjects",
      sourceCode: SRC,
      targetCode: SRC,
      files: [file(1, "sales", "a")],
    });
    assert.deepEqual(out, { ok: false, error: "VALIDATION_ERROR" });
  } finally {
    console.error = log;
  }
});

test("tên tệp chứa «..» được chép; tên đúng bằng «..» bị từ chối", async () => {
  const client = fakeClient();
  await copyQuotationObjects({ sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "a..pdf")] }, client);
  assert.equal(copies(client)[0].Key, `quotations/${DST}/1/sales/a..pdf`);
  assert.throws(
    () => planCopies({ sourceCode: SRC, targetCode: DST, files: [file(1, "sales", "..")] }),
    { name: "ValidationError" }
  );
});
