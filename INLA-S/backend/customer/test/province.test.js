const test = require("node:test");
const assert = require("node:assert");
const { parseCreateCustomer, parseUpdateCustomer } = require("../src/services/validation");
const { PROVINCE_OPTIONS } = require("../src/lib/vietnamProvinces");

const base = { customerType: "business", name: "A", taxId: "0123456789" };

test("63 provinces", () => assert.strictEqual(PROVINCE_OPTIONS.length, 63));
test("create rejects invalid province", () => {
  for (const province of ["Mars", "Ha Noi"]) {
    assert.throws(() => parseCreateCustomer({ ...base, province }), { name: "ValidationError" });
  }
});
test("create and update accept every province", () => {
  for (const province of PROVINCE_OPTIONS) {
    assert.doesNotThrow(() => parseCreateCustomer({ ...base, province }));
    assert.doesNotThrow(() => parseUpdateCustomer({ province }));
  }
});
test("update rejects invalid province, allows omitted", () => {
  assert.throws(() => parseUpdateCustomer({ province: "Mars" }), { name: "ValidationError" });
  assert.doesNotThrow(() => parseUpdateCustomer({ name: "B" }));
});
