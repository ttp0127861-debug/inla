const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

// Thay Lambda client: ghi lại event gửi sang quotation và trả kết quả giả.
let invokes;
let reply;
const original = Module.prototype.require;
Module.prototype.require = function patchedRequire(id) {
  if (id === "@aws-sdk/client-lambda") {
    return {
      LambdaClient: class {
        async send(cmd) {
          invokes.push(cmd.input);
          return reply();
        }
      },
      InvokeCommand: class {
        constructor(input) {
          this.input = input;
        }
      },
    };
  }
  return original.apply(this, arguments);
};
const { handler } = require("../src/index");
const { parseQuotationKey } = require("../src/services/storageKey");
Module.prototype.require = original;

const KEY = "quotations/QUO-261204-123-01/2/sales/bản-vẽ.pdf";
const CLAIMS = { sub: "u1", "cognito:groups": "SALES", email: "sales1@inla.vn" };
const saved = { ...process.env };

const payload = (obj) => ({ StatusCode: 200, Payload: Buffer.from(JSON.stringify(obj)) });

test.beforeEach(() => {
  process.env.ATTACHMENTS_BUCKET = "bkt";
  process.env.ALLOWED_KEY_PREFIXES = "quotations/";
  process.env.QUOTATION_LAMBDA_NAME = "inla-s-dev-quotation";
  process.env.AWS_REGION = "ap-southeast-1";
  process.env.AWS_ACCESS_KEY_ID = "AKIDTEST";
  process.env.AWS_SECRET_ACCESS_KEY = "secret";
  delete process.env.ALLOWED_BUCKETS;
  invokes = [];
  reply = () => payload({ allowed: true });
});
test.afterEach(() => {
  process.env = { ...saved };
});

const presignEvent = (body, claims = CLAIMS) => ({
  routeKey: "POST /storage/presign",
  headers: { authorization: "Bearer tok123" },
  requestContext: { authorizer: { jwt: { claims } } },
  body: JSON.stringify({ bucket: "bkt", objectKey: KEY, ...body }),
});

test("quotation cho phép → 200 presign; gửi đúng event nội bộ (đồng bộ, kèm claims + Bearer)", async () => {
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).method, "GET");
  assert.equal(invokes.length, 1);
  const inv = invokes[0];
  assert.equal(inv.FunctionName, "inla-s-dev-quotation");
  assert.equal(inv.InvocationType, "RequestResponse");
  assert.deepEqual(JSON.parse(Buffer.from(inv.Payload).toString()), {
    source: "inla.s3",
    action: "checkStorageAccess",
    operation: "get",
    quotationCode: "QUO-261204-123-01",
    lineNumber: 2,
    section: "sales",
    fileName: "bản-vẽ.pdf",
    requestContext: { authorizer: { jwt: { claims: CLAIMS } } },
    headers: { authorization: "Bearer tok123" },
  });
});

for (const action of ["get", "put", "delete"]) {
  test(`quotation từ chối → ${action} trả 404 NOT_FOUND, không ký URL`, async () => {
    reply = () => payload({ allowed: false });
    const body = action === "put" ? { action, contentType: "application/pdf", contentLength: 10 } : { action };
    const res = await handler(presignEvent(body));
    assert.equal(res.statusCode, 404);
    assert.equal(JSON.parse(res.body).error.code, "NOT_FOUND");
    assert.equal(JSON.parse(invokes[0].Payload.toString()).operation, action);
  });
}

for (const action of ["put", "delete"]) {
  test(`quotation trả forbidden (vd. file rnd của role khác R&D, QUO-07) → ${action} 403 FORBIDDEN`, async () => {
    reply = () => payload({ allowed: false, forbidden: true });
    const body = action === "put" ? { action, contentType: "application/pdf", contentLength: 10 } : { action };
    const res = await handler(presignEvent(body));
    assert.equal(res.statusCode, 403);
    assert.equal(JSON.parse(res.body).error.code, "FORBIDDEN");
  });
}

test("allowed: true kèm forbidden (dữ liệu lạ) → vẫn chỉ xét allowed", async () => {
  reply = () => payload({ allowed: true, forbidden: true });
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 200);
});

test("put được phép → 200, method PUT", async () => {
  const res = await handler(presignEvent({ action: "put", contentType: "application/pdf", contentLength: 10 }));
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).method, "PUT");
});

test("quotation trả gì khác allowed: true (vd. response HTTP 404 của bản cũ) → 404", async () => {
  reply = () => payload({ statusCode: 404, body: "{}" });
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 404);
});

test("quotation lỗi (FunctionError) → 500, không phải 404", async () => {
  reply = () => ({ StatusCode: 200, FunctionError: "Unhandled", Payload: Buffer.from('{"errorMessage":"db down"}') });
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 500);
});

test("invoke lỗi (mạng/IAM) → 500", async () => {
  reply = () => {
    throw new Error("AccessDeniedException");
  };
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 500);
});

test("thiếu QUOTATION_LAMBDA_NAME → 500, không gọi quotation", async () => {
  delete process.env.QUOTATION_LAMBDA_NAME;
  const res = await handler(presignEvent({ action: "get" }));
  assert.equal(res.statusCode, 500);
  assert.equal(invokes.length, 0);
});

for (const [label, objectKey] of [
  ["thiếu section/file", "quotations/QUO-261204-123-01/2/a.pdf"],
  ["mã BG cũ", "quotations/BG-261204-123-01/2/sales/a.pdf"],
  ["line 0", "quotations/QUO-261204-123-01/0/sales/a.pdf"],
  ["section lạ", "quotations/QUO-261204-123-01/2/other/a.pdf"],
  ["thừa thư mục", "quotations/QUO-261204-123-01/2/sales/x/a.pdf"],
]) {
  test(`key sai định dạng (${label}) → 400, không gọi quotation`, async () => {
    const res = await handler(presignEvent({ action: "get", objectKey }));
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
    assert.equal(invokes.length, 0);
  });
}

test("parseQuotationKey tách code, line, section, tên file", () => {
  assert.deepEqual(parseQuotationKey("quotations/QUO-261204-123-01/12/executor_consolidation/a.png"), {
    quotationCode: "QUO-261204-123-01",
    lineNumber: 12,
    section: "executor_consolidation",
    fileName: "a.png",
  });
});

test("section executor_intake đã bỏ (060): presign key đó → 400, không hỏi quotation", async () => {
  const res = await handler(presignEvent({ action: "get", objectKey: "quotations/QUO-261204-123-01/1/executor_intake/kq.pdf" }));
  assert.equal(res.statusCode, 400);
  assert.equal(invokes.length, 0);
});

test("event nội bộ dọn file vẫn không cần QUOTATION_LAMBDA_NAME và không gọi quotation", async () => {
  delete process.env.QUOTATION_LAMBDA_NAME;
  const res = await handler({ source: "inla.quotation", action: "deleteQuotationObjects", quotationCode: "bad" });
  assert.equal(res.ok, false);
  assert.equal(invokes.length, 0);
});

// Chỉ SALES (`sales`), R&D (`rnd`), EXECUTOR (`executor_consolidation`) có tệp: section khác GET → 404,
// PUT/DELETE → 403, không hỏi quotation.
for (const section of ["qa"]) {
  for (const action of ["get", "put", "delete"]) {
    for (const group of ["QA", "R&D", "EXECUTOR", "ADMIN", "SALES"]) {
      test(`section ${section} → ${action === "get" ? 404 : 403} cho ${group} (${action}), không hỏi quotation`, async () => {
        const res = await handler(
          presignEvent(
            {
              ...(action === "put" ? { action, contentType: "application/pdf", contentLength: 10 } : { action }),
              objectKey: `quotations/QUO-261204-123-01/1/${section}/kq.pdf`,
            },
            { ...CLAIMS, "cognito:groups": group }
          )
        );
        assert.equal(res.statusCode, action === "get" ? 404 : 403);
        assert.equal(invokes.length, 0);
      });
    }
  }
}

// QUO-08: section `executor_consolidation` có tệp → hỏi quotation (quyền EXECUTOR quyết ở quotation), không chặn sớm.
for (const action of ["get", "put", "delete"]) {
  test(`section executor_consolidation (${action}) → hỏi quotation, allowed → 200`, async () => {
    reply = () => payload({ allowed: true });
    const res = await handler(
      presignEvent(
        {
          ...(action === "put" ? { action, contentType: "application/pdf", contentLength: 10 } : { action }),
          objectKey: "quotations/QUO-261204-123-01/1/executor_consolidation/kq.pdf",
        },
        { ...CLAIMS, "cognito:groups": "EXECUTOR" }
      )
    );
    assert.equal(res.statusCode, 200);
    assert.equal(invokes.length, 1);
    const sent = JSON.parse(Buffer.from(invokes[0].Payload).toString());
    assert.equal(sent.section, "executor_consolidation");
    assert.equal(sent.operation, action);
  });
}
