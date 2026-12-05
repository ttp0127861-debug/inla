const test = require("node:test");
const assert = require("node:assert");
const { parseCreateCustomer, parseUpdateCustomer } = require("../src/services/validation");

const base = { customerType: "business", name: "A", taxId: "0123456789", province: "Hà Nội" };
const bad = ["abc", "ftp://x", "javascript:alert(1)", "   ", "http://", "https://" + "a".repeat(260) + ".vn"];

test("create/update reject invalid website", () => {
  for (const website of bad) {
    assert.throws(() => parseCreateCustomer({ ...base, website }), { name: "ValidationError" }, website);
    assert.throws(() => parseUpdateCustomer({ website }), { name: "ValidationError" }, website);
  }
});

test("create/update accept valid, empty and null website", () => {
  assert.doesNotThrow(() => parseCreateCustomer({ ...base, website: "https://example.com" }));
  assert.doesNotThrow(() => parseCreateCustomer({ ...base, website: "http://a.vn/path" }));
  assert.doesNotThrow(() => parseCreateCustomer({ ...base, website: "" }));
  assert.doesNotThrow(() => parseCreateCustomer({ ...base, website: null }));
  assert.doesNotThrow(() => parseUpdateCustomer({ website: null }));
  assert.doesNotThrow(() => parseUpdateCustomer({ name: "B" }));
});
