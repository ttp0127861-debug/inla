const Module = require("module");

const stubs = {
  "inla-s-db": {
    query() {
      throw new Error("inla-s-db query is not used by list SQL tests");
    },
    runWithRequestContext() {
      throw new Error("inla-s-db txn is not used by list SQL tests");
    },
    isDatabaseConfigured() {
      return false;
    },
  },
  "@aws-sdk/client-cognito-identity-provider": {
    CognitoIdentityProviderClient: class CognitoIdentityProviderClient {},
    GetUserCommand: class GetUserCommand {},
  },
  "@aws-sdk/client-lambda": {
    LambdaClient: class LambdaClient {
      async send() {
        throw new Error("Lambda invoke is not used by these tests");
      }
    },
    InvokeCommand: class InvokeCommand {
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
