const assert = require("node:assert/strict");
const { afterEach, test } = require("node:test");

process.env.USER_POOL_ID = process.env.USER_POOL_ID || "pool-test";
const cognito = require("../src/services/cognito");
const handlers = require("../src/handlers/users");

const original = cognito.listUsers;
afterEach(() => {
  cognito.listUsers = original;
});

test("GET /users?role=SALES trả về user nhiều vai trò", async () => {
  cognito.listUsers = async () => [
    { username: "an@inla.vn", name: "An", email: "an@inla.vn", phoneNumber: "", enabled: true, role: "ADMIN", roles: ["ADMIN", "SALES"] },
    { username: "b@inla.vn", name: "B", email: "b@inla.vn", phoneNumber: "", enabled: true, role: "ADMIN", roles: ["ADMIN"] },
  ];
  const res = await handlers.list({ queryStringParameters: { role: "SALES" } });
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 200);
  assert.equal(body.total, 1);
  assert.equal(body.users[0].username, "an@inla.vn");
});
