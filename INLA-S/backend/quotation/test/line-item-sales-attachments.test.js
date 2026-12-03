const Module = require("module");
const test = require("node:test");
const assert = require("node:assert/strict");

const calls = [];
let quotationRow = null;
let lineExists = true;
let attachmentRows = [];

const stubs = {
  "inla-s-db": {
    isDatabaseConfigured: () => true,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM quotation_attachments")) return { rows: attachmentRows };
      if (sql.includes("FROM quotation_line_items_sales")) return { rows: [] };
      if (sql.includes("FROM quotation_line_items")) return { rows: lineExists ? [{ 1: 1 }] : [] };
      if (sql.includes("FROM quotations")) return { rows: quotationRow ? [quotationRow] : [] };
      throw new Error(`unexpected SQL: ${sql}`);
    },
    runWithRequestContext() {
      throw new Error("no writes expected");
    },
  },
  "@aws-sdk/client-cognito-identity-provider": {
    CognitoIdentityProviderClient: class {
      send() {
        throw new Error("Cognito not expected");
      }
    },
    GetUserCommand: class {},
  },
};
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (Object.prototype.hasOwnProperty.call(stubs, id)) return stubs[id];
  return original.apply(this, arguments);
};

const { handler } = require("../src/index");

const CODE = "QUO-260101-001-01";
const OWNER = "owner@example.com";

function event(routeKey, email = OWNER, group = "SALES", line = "1") {
  return {
    routeKey,
    pathParameters: { code: CODE, lineNumber: line },
    queryStringParameters: null,
    requestContext: {
      authorizer: { jwt: { claims: { email, "cognito:groups": [group] } } },
    },
  };
}

const SALES_ROUTE = "GET /quotations/{code}/line-items/{lineNumber}/sales";

function reset() {
  calls.length = 0;
  lineExists = true;
  attachmentRows = [];
  quotationRow = { quotation_code: CODE, workflow_status: "draft", sales_owner_username: OWNER };
}

test("getSales trả field sales kèm attachments đúng thứ tự, lọc sales + chưa xóa", async () => {
  reset();
  attachmentRows = [
    { quotation_code: CODE, line_number: 1, section: "sales", attachment: "b.png", object_key: "k/b.png", mime_type: "image/png", file_size_bytes: "10", uploaded_by: OWNER, uploaded_at: "2026-01-02" },
    { quotation_code: CODE, line_number: 1, section: "sales", attachment: "a.png", object_key: "k/a.png", mime_type: "image/png", file_size_bytes: "5", uploaded_by: OWNER, uploaded_at: "2026-01-01" },
  ];
  const res = await handler(event(SALES_ROUTE));
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.lineNumber, 1);
  assert.deepEqual(body.attachments.map((a) => a.fileName), ["b.png", "a.png"]);
  assert.equal(body.attachments[0].storageKey, "k/b.png");
  const att = calls.find((c) => c.sql.includes("FROM quotation_attachments"));
  assert.match(att.sql, /section = 'sales'::attachment_section_enum/);
  assert.match(att.sql, /deleted_at IS NULL/);
  assert.match(att.sql, /ORDER BY uploaded_at DESC, attachment ASC/);
  assert.deepEqual(att.params, [CODE, 1]);
});

test("dòng không có file → attachments rỗng", async () => {
  reset();
  const res = await handler(event(SALES_ROUTE));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body).attachments, []);
});

test("dòng không tồn tại → 404", async () => {
  reset();
  lineExists = false;
  const res = await handler(event(SALES_ROUTE));
  assert.equal(res.statusCode, 404);
});

test("SALES không phải owner của nháp → 404", async () => {
  reset();
  const res = await handler(event(SALES_ROUTE, "other@example.com"));
  assert.equal(res.statusCode, 404);
});

test("route list attachments sales đã bị gỡ → 404 Route not found", async () => {
  reset();
  const res = await handler(
    event("GET /quotations/{code}/line-items/{lineNumber}/attachments/sales")
  );
  assert.equal(res.statusCode, 404);
  assert.match(res.body, /Route not found\./);
});
