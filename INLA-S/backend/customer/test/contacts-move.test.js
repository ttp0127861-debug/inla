const test = require("node:test");
const assert = require("node:assert");

let draftUsed = true;
let writes = 0;
let emptyResult = false;
let sqls = [];
let targetHasPrimary = false;
const dbPath = require.resolve("inla-s-db", { paths: [__dirname + "/.."] });
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    query: async (sql) => ({ rows: (/FROM quotations/.test(sql) && draftUsed) || (/is_primary = true/.test(sql) && targetHasPrimary) ? [{}] : [] }),
    runWithRequestContext: async (e, fn) => {
      writes++;
      if (emptyResult) {
        fn({ query: (sql) => { sqls.push(sql); return {}; } });
        return [{ rows: [] }];
      }
      return [{ rows: [{ id: "c", customer_id: "k2" }] }]; },
  },
};
const { updateContact, deactivateContact } = require("../src/services/contacts");
const existing = { isPrimary: false, status: 1 };

test("move contact used by draft quotation -> ConflictError", async () => {
  draftUsed = true; writes = 0;
  await assert.rejects(updateContact({}, "k1", "c", { customerId: "k2" }, existing), { name: "ConflictError" });
  assert.strictEqual(writes, 0);
});
test("move allowed when no draft uses contact", async () => {
  draftUsed = false;
  await updateContact({}, "k1", "c", { customerId: "k2" }, existing);
  assert.strictEqual(writes, 1);
});
test("non-move edit ignores drafts", async () => {
  draftUsed = true; writes = 0;
  await updateContact({}, "k1", "c", { fullName: "X" }, existing);
  assert.strictEqual(writes, 1);
});

test("update matching 0 rows (race) -> null so handler returns 404", async () => {
  emptyResult = true; draftUsed = false; sqls = [];
  try {
    assert.strictEqual(await updateContact({}, "k1", "c", { isPrimary: true }, existing), null);
    assert.ok(sqls.some((q) => /is_primary = false/.test(q) && /EXISTS/.test(q)));
    assert.strictEqual(await deactivateContact({}, "k1", "c"), null);
  } finally {
    emptyResult = false;
  }
});

test("move primary contact: 409 khi không gửi isPrimary và đích đã có primary", async () => {
  draftUsed = false; targetHasPrimary = true; writes = 0;
  try {
    await assert.rejects(
      updateContact({}, "k1", "c", { customerId: "k2" }, { isPrimary: true, status: 1 }),
      { name: "ConflictError" }
    );
    assert.strictEqual(writes, 0);
  } finally { targetHasPrimary = false; }
});
test("move primary contact với isPrimary:true -> không 409, hạ cờ primary của đích", async () => {
  draftUsed = false; targetHasPrimary = true; writes = 0;
  try {
    await updateContact({}, "k1", "c", { customerId: "k2", isPrimary: true }, { isPrimary: true, status: 1 });
    assert.strictEqual(writes, 1);
  } finally { targetHasPrimary = false; }
});
