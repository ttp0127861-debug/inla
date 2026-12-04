const test = require("node:test");
const assert = require("node:assert");
const { enrichPrincipal, cognitoIdp, emailCache } = require("../src/middleware/auth");

const ev = (sub, token = "tok") => ({
  headers: { authorization: `Bearer ${token}` },
  requestContext: { authorizer: { jwt: { claims: { sub, username: sub, "cognito:groups": "SALES" } } } },
});

test("GetUser chỉ gọi một lần cho cùng sub (cache)", async () => {
  emailCache.clear();
  let calls = 0;
  const orig = cognitoIdp.send;
  cognitoIdp.send = async () => { calls++; return { UserAttributes: [{ Name: "email", Value: "A@B.co" }] }; };
  try {
    const p1 = await enrichPrincipal(ev("sub-1"));
    const p2 = await enrichPrincipal(ev("sub-1"));
    assert.equal(p1.username, "a@b.co");
    assert.equal(p2.username, "a@b.co");
    assert.equal(calls, 1);
  } finally { cognitoIdp.send = orig; }
});

test("GetUser lỗi -> unresolved, không cache", async () => {
  emailCache.clear();
  const orig = cognitoIdp.send;
  const warn = console.warn;
  console.warn = () => {};
  cognitoIdp.send = async () => { const e = new Error("x"); e.name = "TooManyRequestsException"; throw e; };
  try {
    const p = await enrichPrincipal(ev("sub-2"));
    assert.equal(p.unresolved, true);
    assert.equal(emailCache.size, 0);
  } finally { cognitoIdp.send = orig; console.warn = warn; }
});

test("claim đã có email -> không gọi GetUser", async () => {
  let calls = 0;
  const orig = cognitoIdp.send;
  cognitoIdp.send = async () => { calls++; return {}; };
  try {
    const e = ev("sub-3");
    e.requestContext.authorizer.jwt.claims.email = "x@y.co";
    const p = await enrichPrincipal(e);
    assert.equal(p.username, "x@y.co");
    assert.ok(!p.unresolved);
    assert.equal(calls, 0);
  } finally { cognitoIdp.send = orig; }
});
