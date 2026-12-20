const assert = require("node:assert/strict");
const { afterEach, describe, test } = require("node:test");
const idp = require("@aws-sdk/client-cognito-identity-provider");

process.env.USER_POOL_ID = process.env.USER_POOL_ID || "pool-test";
const cognito = require("../src/services/cognito");

const originalSend = idp.CognitoIdentityProviderClient.prototype.send;
afterEach(() => { idp.CognitoIdentityProviderClient.prototype.send = originalSend; });

function mock(groups, failOn) {
  const calls = [];
  idp.CognitoIdentityProviderClient.prototype.send = async function (command) {
    const name = command.constructor.name;
    calls.push({ name, group: command.input.GroupName });
    if (name === "AdminGetUserCommand") {
      return { Username: "u@inla.vn", Enabled: true, UserAttributes: [{ Name: "email", Value: "u@inla.vn" }] };
    }
    if (name === "AdminListGroupsForUserCommand") return { Groups: groups.map((g) => ({ GroupName: g })) };
    if (name === failOn) {
      const e = new Error("throttled");
      e.name = "TooManyRequestsException";
      throw e;
    }
    return {};
  };
  return calls;
}

describe("đổi vai trò", () => {
  test("thêm nhóm lỗi thì không gỡ nhóm cũ", async () => {
    const calls = mock(["SALES"], "AdminAddUserToGroupCommand");
    await assert.rejects(cognito.updateUser("u@inla.vn", { role: "QA" }));
    assert.equal(calls.some((c) => c.name === "AdminRemoveUserFromGroupCommand"), false);
  });

  test("thành công: thêm trước rồi gỡ nhóm cũ", async () => {
    const calls = mock(["SALES"], null);
    await cognito.updateUser("u@inla.vn", { role: "QA" });
    const mut = calls.filter((c) => /AddUser|RemoveUser/.test(c.name));
    assert.deepEqual(mut.map((c) => [c.name, c.group]), [
      ["AdminAddUserToGroupCommand", "QA"],
      ["AdminRemoveUserFromGroupCommand", "SALES"],
    ]);
  });

  test("role trùng nhóm đang có thì không gỡ nhóm khác", async () => {
    const calls = mock(["ADMIN", "SALES"], null);
    await cognito.updateUser("u@inla.vn", { role: "ADMIN" });
    assert.equal(calls.some((c) => /AddUser|RemoveUser/.test(c.name)), false);
  });
});
