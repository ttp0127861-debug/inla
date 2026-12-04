const test = require("node:test");
const assert = require("node:assert");
const { assertActiveSalesUser } = require("../src/lib/cognito");
const { parseAddSales } = require("../src/services/validation");

process.env.USER_POOL_ID = "pool";
const mk = (get, groups) => ({
  send: async (cmd) => {
    const n = cmd.constructor.name;
    if (n === "AdminGetUserCommand") return get();
    return { Groups: groups.map((g) => ({ GroupName: g })) };
  },
});

test("rejects non-email", () => {
  assert.throws(() => parseAddSales({ salesUsername: "nguyenvana" }), { name: "ValidationError" });
});
test("ok for enabled SALES", async () => {
  await assertActiveSalesUser("a@b.co", mk(() => ({ Enabled: true }), ["SALES"]));
});
test("not found -> ValidationError", async () => {
  const c = mk(() => { const e = new Error("x"); e.name = "UserNotFoundException"; throw e; }, []);
  await assert.rejects(assertActiveSalesUser("a@b.co", c), { name: "ValidationError" });
});
test("disabled -> ValidationError", async () => {
  await assert.rejects(assertActiveSalesUser("a@b.co", mk(() => ({ Enabled: false }), ["SALES"])), { name: "ValidationError" });
});
test("not SALES -> ValidationError", async () => {
  await assert.rejects(assertActiveSalesUser("a@b.co", mk(() => ({ Enabled: true }), ["DIRECTOR"])), { name: "ValidationError" });
});
test("infra error propagates as non-validation", async () => {
  const c = mk(() => { const e = new Error("denied"); e.name = "AccessDeniedException"; throw e; }, []);
  await assert.rejects(assertActiveSalesUser("a@b.co", c), (e) => e.name === "AccessDeniedException");
});
