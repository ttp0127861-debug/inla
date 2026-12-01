const { fail, mapError } = require("./lib/http");
const { requireAdmin, requireSignedIn, requireUserDirectory } = require("./middleware/auth");
const users = require("./handlers/users");
const roles = require("./handlers/roles");

exports.handler = async (event) => {
  try {
    if (!process.env.USER_POOL_ID) return fail(500, "INTERNAL_ERROR", "USER_POOL_ID is not configured.");

    const key = event.routeKey;
    if (key === "GET /roles") {
      const denied = requireAdmin(event);
      if (denied) return denied;
      return await roles.list();
    }
    if (key === "GET /users") {
      const denied = requireUserDirectory(event);
      if (denied) return denied;
      return await users.list(event);
    }
    if (key === "GET /users/{username}") {
      const denied = requireSignedIn(event);
      if (denied) return denied;
      return await users.get(event);
    }

    const denied = requireAdmin(event);
    if (denied) return denied;
    if (key === "POST /users") return await users.create(event);
    if (key === "PUT /users/{username}") return await users.update(event);
    if (key === "POST /users/{username}/disable") return await users.disable(event);
    if (key === "POST /users/{username}/enable") return await users.enable(event);
    if (key === "POST /users/{username}/reset-password") return await users.resetPassword(event);
    return fail(404, "NOT_FOUND", "Route not found.");
  } catch (error) {
    if (error.name === "ValidationError") return fail(400, "VALIDATION_ERROR", error.message);
    return mapError(error);
  }
};
