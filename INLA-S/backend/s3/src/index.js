const { fail, mapError } = require("./lib/http");
const { requireAuthenticated } = require("./middleware/auth");
const { storageEnvFailure } = require("./services/storagePolicy");
const presign = require("./handlers/presign");

exports.handler = async (event) => {
  try {
    const key = event.routeKey;
    if (key === "POST /storage/presign") {
      const denied = requireAuthenticated(event);
      if (denied) return denied;
      const configErr = storageEnvFailure();
      if (configErr) return configErr;
      return presign.handle(event);
    }
    return fail(404, "NOT_FOUND", "Route not found.");
  } catch (error) {
    if (error.name === "ValidationError") return fail(400, "VALIDATION_ERROR", error.message);
    return mapError(error);
  }
};