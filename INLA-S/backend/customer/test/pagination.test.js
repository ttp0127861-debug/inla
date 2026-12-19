const test = require("node:test");
const assert = require("node:assert");
const { parsePagination } = require("../src/lib/request");

test("parsePagination rejects huge page", () => {
  assert.throws(() => parsePagination({ page: "99999999999999999999" }), { name: "ValidationError" });
  assert.throws(() => parsePagination({ page: "100001" }), { name: "ValidationError" });
});

test("parsePagination accepts normal page", () => {
  assert.deepStrictEqual(parsePagination({ page: "3", pageSize: "10" }), { page: 3, pageSize: 10, offset: 20 });
  assert.strictEqual(parsePagination({ page: "100000" }).page, 100000);
});
