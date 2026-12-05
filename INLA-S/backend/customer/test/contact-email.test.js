const test = require("node:test");
const assert = require("node:assert");
const { parseCreateContact, parseUpdateContact } = require("../src/services/validation");

const base = { fullName: "A", phone: "0123" };

test("create contact rejects malformed email", () => {
  assert.throws(() => parseCreateContact({ ...base, email: "abc" }), { name: "ValidationError" });
});

test("update contact rejects malformed email", () => {
  assert.throws(() => parseUpdateContact({ email: "abc" }), { name: "ValidationError" });
});

test("create contact normalizes valid email", () => {
  assert.strictEqual(parseCreateContact({ ...base, email: "  A@B.com " }).email, "a@b.com");
});

test("create contact accepts missing/null/empty email as null", () => {
  for (const email of [undefined, null, ""]) {
    assert.strictEqual(parseCreateContact({ ...base, email }).email, null);
  }
});
