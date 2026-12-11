const test = require("node:test");
const assert = require("node:assert");
const { escapeLike, phoneSearchPatterns } = require("../src/services/validation");

test("escapeLike escapes wildcards and backslash", () => {
  assert.strictEqual(escapeLike("a_b%c\\d"), "a\\_b\\%c\\\\d");
});

test("phoneSearchPatterns escapes trimmed pattern", () => {
  assert.deepStrictEqual(phoneSearchPatterns("_"), ["%\\_%"]);
  assert.deepStrictEqual(phoneSearchPatterns("09_1 2"), ["%09\\_1 2%"]);
  assert.deepStrictEqual(phoneSearchPatterns("ABC 2"), ["%ABC 2%"]);
  assert.deepStrictEqual(phoneSearchPatterns("0901 234 567"), ["%0901 234 567%", "%0901234567%"]);
});
