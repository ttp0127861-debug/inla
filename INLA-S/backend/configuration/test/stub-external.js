const Module = require("module");

/** Test không gọi DB / Cognito thật: các test gán lại hàm cần dùng bằng `Object.assign(require(id), …)`. */
const stubs = {
  "inla-s-db": {
    query() {
      throw new Error("inla-s-db query is not stubbed in this test");
    },
    runWithRequestContext() {
      throw new Error("inla-s-db txn is not stubbed in this test");
    },
    isDatabaseConfigured() {
      return true;
    },
  },
  "@aws-sdk/client-cognito-identity-provider": {
    CognitoIdentityProviderClient: class CognitoIdentityProviderClient {
      async send() {
        throw new Error("Cognito is not stubbed in this test");
      }
    },
    GetUserCommand: class GetUserCommand {
      constructor(input) {
        this.input = input;
      }
    },
  },
};

const original = Module.prototype.require;
Module.prototype.require = function patchedRequire(id) {
  if (Object.prototype.hasOwnProperty.call(stubs, id)) return stubs[id];
  return original.apply(this, arguments);
};
