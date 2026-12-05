const test = require("node:test");
const assert = require("node:assert/strict");
const { mapError } = require("../src/lib/http");

function pgError(code, message = "x") {
  return Object.assign(new Error(message), { code });
}

function body(res) {
  return JSON.parse(res.body).error;
}

const originalError = console.error;
test.before(() => {
  console.error = () => {};
});
test.after(() => {
  console.error = originalError;
});

test("23505 → 409 CONFLICT (giữ nguyên)", () => {
  const res = mapError(pgError("23505"));
  assert.equal(res.statusCode, 409);
  assert.equal(body(res).code, "CONFLICT");
});

test("23503 → 400 (giữ nguyên)", () => {
  const res = mapError(pgError("23503"));
  assert.equal(res.statusCode, 400);
  assert.match(body(res).message, /customer or contact reference/);
});

for (const code of ["23514", "23502"]) {
  test(`${code} (CHECK/NOT NULL) → 400 VALIDATION_ERROR, không lộ tên ràng buộc`, () => {
    const res = mapError(pgError(code, 'new row violates check constraint "quotations_draft_live_pair_chk"'));
    assert.equal(res.statusCode, 400);
    assert.equal(body(res).code, "VALIDATION_ERROR");
    assert.doesNotMatch(body(res).message, /quotations_draft_live_pair_chk/);
  });
}

test("P0001 từ trigger rule non-draft → 400 kèm message của trigger", () => {
  const msg = "quotation_sales_data flute_type E does not match layer_count 5 (QUO-260101-123-001 cycle c)";
  const res = mapError(pgError("P0001", msg));
  assert.equal(res.statusCode, 400);
  assert.equal(body(res).code, "VALIDATION_ERROR");
  assert.equal(body(res).message, msg);
});

test("P0001 message rỗng hoặc quá dài → message chung", () => {
  assert.equal(body(mapError(pgError("P0001", ""))).message, "Quotation data violates a business rule.");
  assert.equal(body(mapError(pgError("P0001", "a".repeat(301)))).message, "Quotation data violates a business rule.");
});

for (const code of ["22P02", "22003", "22001"]) {
  test(`${code} (giá trị không vừa kiểu cột) → 400`, () => {
    const res = mapError(pgError(code));
    assert.equal(res.statusCode, 400);
    assert.equal(body(res).code, "VALIDATION_ERROR");
  });
}

test("lỗi khác → 500 INTERNAL_ERROR", () => {
  const res = mapError(new Error("boom"));
  assert.equal(res.statusCode, 500);
  assert.equal(body(res).code, "INTERNAL_ERROR");
});
