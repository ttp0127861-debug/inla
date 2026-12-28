const test = require("node:test");
const assert = require("node:assert");
const {
  parseCreateCustomer,
  parseUpdateCustomer,
  parseCreateContact,
  parseUpdateContact,
} = require("../src/services/validation");

const base = { customerType: "business", name: "A", taxId: "0123456789", province: "Hà Nội" };
const contact = { fullName: "B", phone: "0900000000" };
const multiline = "Dòng 1\nDòng 2\r\n\tDòng 3";

test("create/update keep newlines and tabs in notes and addressLine", () => {
  const created = parseCreateCustomer({
    ...base,
    notes: multiline,
    addressLine: multiline,
    contacts: [{ ...contact, notes: multiline }],
  });
  assert.strictEqual(created.notes, multiline);
  assert.strictEqual(created.addressLine, multiline);
  assert.strictEqual(created.contacts[0].notes, multiline);

  const updated = parseUpdateCustomer({ notes: multiline, addressLine: multiline });
  assert.strictEqual(updated.notes, multiline);
  assert.strictEqual(updated.addressLine, multiline);

  assert.strictEqual(parseCreateContact({ ...contact, notes: multiline }).notes, multiline);
  assert.strictEqual(parseUpdateContact({ notes: multiline }).notes, multiline);
});

test("other control characters are still rejected", () => {
  const error = { name: "ValidationError" };
  for (const bad of ["a\u0000b", "a\u000Bb", "a\u000Cb", "a\u001Bb"]) {
    assert.throws(() => parseCreateCustomer({ ...base, notes: bad }), error);
    assert.throws(() => parseCreateCustomer({ ...base, addressLine: bad }), error);
    assert.throws(() => parseUpdateCustomer({ notes: bad }), error);
    assert.throws(() => parseUpdateCustomer({ addressLine: bad }), error);
    assert.throws(() => parseCreateContact({ ...contact, notes: bad }), error);
    assert.throws(() => parseUpdateContact({ notes: bad }), error);
  }
});
