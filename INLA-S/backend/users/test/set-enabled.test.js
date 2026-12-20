const assert = require("node:assert/strict");
const { afterEach, describe, test } = require("node:test");
const idp = require("@aws-sdk/client-cognito-identity-provider");

process.env.USER_POOL_ID = process.env.USER_POOL_ID || "pool-test";
const cognito = require("../src/services/cognito");

const originalSend = idp.CognitoIdentityProviderClient.prototype.send;
const originalError = console.error;
afterEach(() => {
  idp.CognitoIdentityProviderClient.prototype.send = originalSend;
  console.error = originalError;
});

function mock(enabled, failOn) {
  const calls = [];
  idp.CognitoIdentityProviderClient.prototype.send = async function (command) {
    const name = command.constructor.name;
    calls.push(name);
    if (name === "AdminGetUserCommand") {
      return { Username: "u@inla.vn", Enabled: enabled, UserAttributes: [{ Name: "email", Value: "u@inla.vn" }] };
    }
    if (name === "AdminListGroupsForUserCommand") return { Groups: [{ GroupName: "SALES" }] };
    if (name === failOn) throw new Error("boom");
    return {};
  };
  return calls;
}

describe("khóa tài khoản", () => {
  test("disable xong thì thu hồi phiên", async () => {
    const calls = mock(true, null);
    await cognito.setEnabled("u@inla.vn", false);
    assert.ok(calls.indexOf("AdminUserGlobalSignOutCommand") > calls.indexOf("AdminDisableUserCommand"));
  });

  test("đã disabled thì không gửi lại", async () => {
    const calls = mock(false, null);
    await cognito.setEnabled("u@inla.vn", false);
    assert.equal(calls.includes("AdminDisableUserCommand"), false);
    assert.equal(calls.includes("AdminUserGlobalSignOutCommand"), false);
  });

  test("sign-out lỗi không làm hỏng kết quả khóa", async () => {
    console.error = () => {};
    mock(true, "AdminUserGlobalSignOutCommand");
    await cognito.setEnabled("u@inla.vn", false);
  });

  test("enable không sign-out", async () => {
    const calls = mock(false, null);
    await cognito.setEnabled("u@inla.vn", true);
    assert.equal(calls.includes("AdminUserGlobalSignOutCommand"), false);
  });
});
