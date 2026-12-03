const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

const calls = [];
const stubs = {
  "inla-s-db": {
    query: async (text, params) => {
      calls.push({ text, params });
      if (/next_quotation_code/.test(text)) return { rows: [{ code: "QUO-260101-123-01" }] };
      if (/FROM customer_contacts|customer_sales_relations|FROM customers/.test(text)) {
        return { rows: [{ id: "x", customer_id: "11111111-1111-4111-8111-111111111111" }] };
      }
      throw new Error("query must not be reached: " + text);
    },
    runWithRequestContext: async () => {
      throw new Error("txn must not be reached");
    },
    isDatabaseConfigured: () => true,
  },
  "@aws-sdk/client-cognito-identity-provider": {
    CognitoIdentityProviderClient: class {
      async send() {
        return {};
      }
    },
    GetUserCommand: class {},
  },
};
const original = Module.prototype.require;
Module.prototype.require = function patched(id) {
  if (Object.prototype.hasOwnProperty.call(stubs, id)) return stubs[id];
  return original.apply(this, arguments);
};
const { handler } = require("../src/index");

function event(group, body) {
  return {
    routeKey: "POST /quotations",
    requestContext: {
      authorizer: {
        jwt: { claims: { username: "sales.user@example.com", sub: "u-123", "cognito:groups": [group] } },
      },
    },
    body: JSON.stringify(body),
  };
}

test("POST /quotations: QA is forbidden", async () => {
  const res = await handler(event("QA", { customerId: "x" }));
  assert.equal(res.statusCode, 403);
});

test("POST /quotations: SALES without customerId gets 400 and no DB call", async () => {
  const res = await handler(event("SALES", {}));
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).error.code, "VALIDATION_ERROR");
  assert.equal(calls.length, 0);
});
