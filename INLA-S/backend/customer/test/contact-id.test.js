const test = require("node:test");
const assert = require("node:assert");
const { parseContactId } = require("../src/services/validation");

test("contactId không phải UUID -> ValidationError", () => {
  assert.throws(() => parseContactId("abc"), { name: "ValidationError" });
  assert.throws(() => parseContactId(undefined), { name: "ValidationError" });
});
test("contactId UUID hợp lệ được chấp nhận", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";
  assert.strictEqual(parseContactId(id), id);
});
