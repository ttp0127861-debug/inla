const assert = require("node:assert/strict");
const { test } = require("node:test");
const sdk = require("@aws-sdk/client-cognito-identity-provider");

process.env.USER_POOL_ID = process.env.USER_POOL_ID || "pool-test";

const cognito = require("../src/services/cognito");
const { ROLES } = require("../src/services/validation");

test("listUsers dùng ListUsersInGroup, không gọi AdminListGroupsForUser", async () => {
  const names = Array.from({ length: 50 }, (_, i) => `u${i}@inla.vn`);
  const roleOf = (i) => ROLES[i % ROLES.length];
  const seen = [];
  const original = sdk.CognitoIdentityProviderClient.prototype.send;
  sdk.CognitoIdentityProviderClient.prototype.send = async function send(command) {
    const type = command.constructor.name;
    seen.push(type);
    if (type === "ListUsersCommand") {
      return { Users: names.map((Username) => ({ Username, Enabled: true, Attributes: [] })) };
    }
    if (type === "ListUsersInGroupCommand") {
      const role = command.input.GroupName;
      return { Users: names.filter((_, i) => roleOf(i) === role).map((Username) => ({ Username })) };
    }
    throw new Error(`Unexpected ${type}`);
  };
  try {
    const result = await cognito.listUsers();
    assert.equal(result.length, 50);
    result.forEach((user, i) => assert.equal(user.role, roleOf(i)));
    assert.ok(!seen.includes("AdminListGroupsForUserCommand"));
    assert.equal(seen.filter((t) => t === "ListUsersInGroupCommand").length, ROLES.length);
  } finally {
    sdk.CognitoIdentityProviderClient.prototype.send = original;
  }
});
