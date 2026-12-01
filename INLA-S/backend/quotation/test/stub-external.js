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
};

const original = Module.prototype.require;
Module.prototype.require = function patchedRequire(id) {
  if (Object.prototype.hasOwnProperty.call(stubs, id)) return stubs[id];
  return original.apply(this, arguments);
};
