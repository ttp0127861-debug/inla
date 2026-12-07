require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const { escapeLike } = require("../src/lib/escapeLike");
const { buildListQuotationsQuery } = require("../src/services/quotations");

const PAGE = { page: 1, pageSize: 20, offset: 0 };
const event = { __principal: { role: "ADMIN", username: "a@example.com", groups: ["ADMIN"] } };

test("escapeLike escapes backslash, percent and underscore", () => {
  assert.equal(escapeLike("a_b%c\\d"), "a\\_b\\%c\\\\d");
});

test("list search escapes q and declares ESCAPE on both ILIKE", () => {
  const b = buildListQuotationsQuery(event, { q: "50%_x" }, PAGE);
  assert.equal(b.listSql.split("ESCAPE '\\'").length - 1, 2);
  assert.equal(b.countSql.split("ESCAPE '\\'").length - 1, 2);
  assert.ok(b.listParams.includes("%50\\%\\_x%"));
  assert.ok(b.countParams.includes("%50\\%\\_x%"));
});
