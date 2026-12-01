const { fail } = require("../lib/http");

function claimsOf(event) {
  return event.requestContext?.authorizer?.jwt?.claims || null;
}

/** Minimal gate: any request with API Gateway JWT authorizer claims. */
function requireAuthenticated(event) {
  const claims = claimsOf(event);
  if (!claims) {
    return fail(401, "UNAUTHORIZED", "A valid Cognito access token is required.");
  }
  return null;
}

module.exports = { requireAuthenticated, claimsOf };