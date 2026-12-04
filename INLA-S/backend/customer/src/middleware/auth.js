const { CognitoIdentityProviderClient, GetUserCommand } = require("@aws-sdk/client-cognito-identity-provider");
const { fail } = require("../lib/http");

const cognitoIdp = new CognitoIdentityProviderClient({
  region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-southeast-1",
});

const EMAIL_CACHE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CACHE_MAX = 500;
const emailCache = new Map(); // sub -> { email, exp }

function cachedEmail(sub) {
  const hit = emailCache.get(sub);
  if (hit && hit.exp > Date.now()) return hit.email;
  if (hit) emailCache.delete(sub);
  return null;
}

function cacheEmail(sub, email) {
  emailCache.delete(sub);
  if (emailCache.size >= EMAIL_CACHE_MAX) {
    const now = Date.now();
    for (const [key, value] of emailCache) {
      if (value.exp <= now) emailCache.delete(key);
    }
    if (emailCache.size >= EMAIL_CACHE_MAX) {
      emailCache.delete(emailCache.keys().next().value);
    }
  }
  emailCache.set(sub, { email, exp: Date.now() + EMAIL_CACHE_TTL_MS });
}

const GROUP_ORDER = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"];

function claimsOf(event) {
  return event.requestContext?.authorizer?.jwt?.claims || null;
}

function groupsFromClaims(claims) {
  const raw = claims["cognito:groups"];
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw)
    .replace(/[\[\]]/g, "")
    .split(/[\s,]+/)
    .filter(Boolean);
}

function textClaim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function bearerAccessToken(event) {
  const headers = event?.headers || {};
  const auth = headers.authorization || headers.Authorization || "";
  return auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
}

function mergedIdentityClaims(event) {
  return claimsOf(event) || {};
}

function usernameFromClaims(claims) {
  const email = textClaim(claims.email);
  const cognitoUsername = textClaim(claims["cognito:username"]);
  const username = textClaim(claims.username);
  for (const value of [email, username, cognitoUsername]) {
    if (value && value.includes("@")) return value.toLowerCase();
  }
  return (cognitoUsername || username || email || "").toLowerCase();
}

function resolveActorUsername(event) {
  return usernameFromClaims(claimsOf(event) || {});
}

function customerRole(groups) {
  if (groups.includes("ADMIN")) return "ADMIN";
  if (groups.includes("SALES")) return "SALES";
  const known = GROUP_ORDER.filter((group) => groups.includes(group));
  const extra = groups.filter((group) => !GROUP_ORDER.includes(group));
  return known[0] || extra[0] || "";
}

function buildPrincipal(event, username) {
  const claims = mergedIdentityClaims(event);
  const groups = groupsFromClaims(claims);
  return {
    username,
    role: customerRole(groups),
    groups,
  };
}

function getPrincipal(event) {
  if (event.__principal) return event.__principal;
  return buildPrincipal(event, resolveActorUsername(event));
}

/** Cognito access token `username` is often UUID; resolve login email via GetUser. */
async function enrichPrincipal(event) {
  if (event.__principal) return event.__principal;
  let username = resolveActorUsername(event);
  let unresolved = false;
  if (!username.includes("@")) {
    const sub = textClaim(mergedIdentityClaims(event).sub);
    const hit = sub ? cachedEmail(sub) : null;
    if (hit) {
      username = hit;
    } else {
      const token = bearerAccessToken(event);
      if (token) {
        try {
          const user = await cognitoIdp.send(new GetUserCommand({ AccessToken: token }));
          const email = (user.UserAttributes || []).find((attr) => attr.Name === "email")?.Value;
          if (email && email.includes("@")) {
            username = email.toLowerCase();
            if (sub) cacheEmail(sub, username);
          }
        } catch (error) {
          console.warn("Cognito GetUser for actor email failed:", error.name || error.message);
        }
      }
      if (!username.includes("@")) unresolved = true;
    }
  }
  event.__principal = buildPrincipal(event, username);
  if (unresolved) event.__principal.unresolved = true;
  return event.__principal;
}

function requireCustomerModule(event) {
  const claims = claimsOf(event);
  if (!claims) return fail(401, "UNAUTHORIZED", "A valid Cognito access token is required.");
  const role = customerRole(groupsFromClaims(claims));
  if (role !== "ADMIN" && role !== "SALES") {
    return fail(403, "FORBIDDEN", "Only ADMIN or SALES can access customer APIs.");
  }
  return null;
}

function requireAdmin(event) {
  const claims = claimsOf(event);
  if (!claims) return fail(401, "UNAUTHORIZED", "A valid Cognito access token is required.");
  if (!groupsFromClaims(claims).includes("ADMIN")) {
    return fail(403, "FORBIDDEN", "Only ADMIN can perform this action.");
  }
  return null;
}

function isAdmin(event) {
  return getPrincipal(event).role === "ADMIN";
}

module.exports = {
  requireCustomerModule,
  requireAdmin,
  enrichPrincipal,
  cognitoIdp,
  emailCache,
  getPrincipal,
  isAdmin,
  claimsOf,
};
