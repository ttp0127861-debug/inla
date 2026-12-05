const test = require("node:test");
const assert = require("node:assert");
const { parseCreateCustomer, parseUpdateCustomer } = require("../src/services/validation");

const base = { customerType: "business", name: "A", taxId: "0123456789", province: "Hà Nội" };

test("create/update reject invalid customer email", () => {
  for (const email of ["not-an-email", "a@b", "   ", 123]) {
    assert.throws(() => parseCreateCustomer({ ...base, email }), { name: "ValidationError" }, String(email));
    assert.throws(() => parseUpdateCustomer({ email }), { name: "ValidationError" }, String(email));
  }
});

test("create/update normalize valid email and keep null/empty/absent", () => {
  assert.strictEqual(parseCreateCustomer({ ...base, email: "  A@B.com " }).email, "a@b.com");
  assert.strictEqual(parseUpdateCustomer({ email: "  A@B.com " }).email, "a@b.com");
  assert.strictEqual(parseCreateCustomer({ ...base, email: "" }).email, null);
  assert.strictEqual(parseCreateCustomer({ ...base, email: null }).email, null);
  assert.strictEqual(parseCreateCustomer(base).email, null);
  assert.strictEqual(parseUpdateCustomer({ email: "" }).email, null);
  assert.strictEqual(parseUpdateCustomer({ email: null }).email, null);
  assert.ok(!("email" in parseUpdateCustomer({ name: "B" })));
});
