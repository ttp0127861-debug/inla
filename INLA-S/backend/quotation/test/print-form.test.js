const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

const CODE = "QUO-261204-123-01";
const OWNER = "sales1@inla.vn";

let quotationRow;
Object.assign(db, {
  isDatabaseConfigured: () => true,
  query: async (text, params) => {
    if (/FROM quotation_line_items WHERE quotation_code/.test(text)) {
      return { rows: [{ line_number: 1, item_name: "Thùng A" }, { line_number: 2, item_name: null }] };
    }
    if (/FROM quotations WHERE quotation_code = \$1/.test(text) || /WHERE q\.quotation_code = \$1/.test(text)) {
      return { rows: quotationRow && params[0] === quotationRow.quotation_code ? [quotationRow] : [] };
    }
    throw new Error(`unexpected query: ${text}`);
  },
});

const { requestPrintForm, parsePrintBody, canPrint, PRINT_FORMS, printedAtText } = require("../src/services/printForm");
const { handler } = require("../src/index");

const saved = { ...process.env };
test.beforeEach(() => {
  process.env.S3_LAMBDA_NAME = "s3-fn";
  process.env.FILE_GENERATOR_LAMBDA_NAME = "gen-fn";
  quotationRow = { quotation_code: CODE, workflow_status: "approved", sales_owner_username: OWNER };
});
test.afterEach(() => {
  process.env = { ...saved };
});

const NOW = new Date("2026-12-09T03:15:00Z");

function fakeClient({ s3Answer, s3FunctionError, s3Throws, genThrows } = {}) {
  const calls = [];
  return {
    calls,
    async send(command) {
      const input = command.input;
      calls.push(input);
      if (input.FunctionName === "s3-fn") {
        if (s3Throws) throw new Error("boom");
        const answer = s3Answer ?? { ok: true, putUrl: "https://s3/put?sig", getUrl: "https://s3/get?sig" };
        return { FunctionError: s3FunctionError, Payload: Buffer.from(JSON.stringify(answer)) };
      }
      if (genThrows) throw new Error("gen down");
      return { StatusCode: 202 };
    },
  };
}

test("ma trận trạng thái × form (đúng bảng user chốt)", () => {
  const statuses = ["draft", "qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed", "cancelled"];
  const expectSales = new Set(["qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"]);
  const expectTech = new Set(["executor_consolidation", "approved", "rejected", "closed"]);
  for (const s of statuses) {
    assert.equal(canPrint("sales", s), expectSales.has(s), `sales/${s}`);
    assert.equal(canPrint("qa", s), expectTech.has(s), `qa/${s}`);
    assert.equal(canPrint("rnd", s), expectTech.has(s), `rnd/${s}`);
  }
});

test("parsePrintBody: chỉ nhận sales | qa | rnd", () => {
  assert.deepEqual(parsePrintBody({ form: "qa" }), { form: "qa" });
  for (const bad of [{}, { form: "" }, { form: "QA" }, { form: "executor" }, { form: 1 }, { form: "__proto__" }, { form: "toString" }, null]) {
    assert.throws(() => parsePrintBody(bad), { name: "ValidationError" }, JSON.stringify(bad));
  }
});

test("template theo form: BM02-QT01-BH / FORM-QA / BM03-QT02-LTM", () => {
  assert.equal(PRINT_FORMS.sales.templateName, "BM02-QT01-BH");
  assert.equal(PRINT_FORMS.qa.templateName, "FORM-QA");
  assert.equal(PRINT_FORMS.rnd.templateName, "BM03-QT02-LTM");
});

test("giờ in theo UTC+7, dd/MM/yyyy HH:mm", () => {
  assert.equal(printedAtText(NOW), "09/12/2026 10:15");
});

test("thành công: s3 đồng bộ trước, file-generator bất đồng bộ sau, trả URL GET", async () => {
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "rnd", { client, now: NOW, requestId: "abcdef12-0000" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { url: "https://s3/get?sig", fileName: `PASX-${CODE}.pdf` });

  const [s3Call, genCall] = client.calls;
  assert.equal(s3Call.InvocationType, "RequestResponse");
  const s3Payload = JSON.parse(s3Call.Payload.toString());
  assert.equal(s3Payload.source, "inla.quotation");
  assert.equal(s3Payload.action, "presignGeneratedObject");
  assert.equal(s3Payload.objectKey, `quotations/${CODE}/print/rnd-20261209-031500-abcdef12.pdf`);
  assert.equal(s3Payload.contentType, "application/pdf");

  assert.equal(genCall.FunctionName, "gen-fn");
  assert.equal(genCall.InvocationType, "Event");
  const gen = JSON.parse(genCall.Payload.toString());
  assert.equal(gen.templateName, "BM03-QT02-LTM");
  assert.equal(gen.putUrl, "https://s3/put?sig");
  assert.equal(gen.contentType, "application/pdf");
  assert.equal(gen.requestId, "abcdef12-0000");
  assert.deepEqual(gen.data, {
    quotationCode: CODE,
    printedAt: "09/12/2026 10:15",
    lines: [{ lineNumber: 1, productName: "Thùng A" }, { lineNumber: 2, productName: "" }],
  });
  assert.equal("getUrl" in gen, false, "URL GET không đi vào file-generator");
});

test("sai trạng thái → 409, không gọi Lambda nào", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "qa", { client, now: NOW });
  assert.equal(res.statusCode, 409);
  assert.equal(client.calls.length, 0);
});

test("thiếu env tên Lambda → 500, không gọi Lambda nào", async () => {
  delete process.env.FILE_GENERATOR_LAMBDA_NAME;
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW });
  assert.equal(res.statusCode, 500);
  assert.equal(client.calls.length, 0);
});

test("s3 lỗi (FunctionError / ok:false / ném) → 500 và không gọi file-generator", async () => {
  for (const opts of [{ s3FunctionError: "Unhandled" }, { s3Answer: { ok: false, error: "VALIDATION_ERROR" } }, { s3Throws: true }]) {
    const client = fakeClient(opts);
    const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW });
    assert.equal(res.statusCode, 500, JSON.stringify(opts));
    assert.equal(client.calls.filter((c) => c.FunctionName === "gen-fn").length, 0);
  }
});

test("invoke file-generator lỗi → 500", async () => {
  const res = await requestPrintForm(quotationRow, "sales", { client: fakeClient({ genThrows: true }), now: NOW });
  assert.equal(res.statusCode, 500);
});

test("route: body sai → 400; SALES không phải chủ → 404 (không lộ tồn tại)", async () => {
  const ev = (role, body, email) => ({
    routeKey: "POST /quotations/{code}/print",
    pathParameters: { code: CODE },
    body: JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { "cognito:groups": role, email: email || `${role.toLowerCase()}@inla.vn` } } } },
  });
  assert.equal((await handler(ev("QA", { form: "nope" }))).statusCode, 400);
  assert.equal((await handler(ev("SALES", { form: "sales" }, "other@inla.vn"))).statusCode, 404);
  quotationRow.workflow_status = "draft";
  assert.equal((await handler(ev("QA", { form: "qa" }))).statusCode, 404);
});
