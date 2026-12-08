const { isDatabaseConfigured } = require("inla-s-db");
const { fail, mapError } = require("./lib/http");
const { requireAdmin, enrichPrincipal } = require("./middleware/auth");
const slaConfig = require("./handlers/slaConfig");

async function route(event) {
  if (!isDatabaseConfigured()) {
    return fail(500, "INTERNAL_ERROR", "DATABASE_URL is not configured.");
  }
  const denied = requireAdmin(event);
  if (denied) return denied;
  const principal = await enrichPrincipal(event);
  if (principal.unresolved) {
    return fail(503, "SERVICE_UNAVAILABLE", "Unable to resolve user identity. Please retry.");
  }

  const key = event.routeKey;
  if (key === "GET /sla-configurations") return slaConfig.list(event);
  if (key === "POST /sla-configurations") return slaConfig.create(event);
  if (key === "GET /sla-configurations/history") return slaConfig.history(event);
  return fail(404, "NOT_FOUND", "Route not found.");
}

exports.handler = async (event) => {
  try {
    // `await` bắt buộc: `return promise` trong try không bắt được reject → lỗi thoát khỏi Lambda (API Gateway 500).
    return await route(event);
  } catch (error) {
    if (error.name === "ValidationError") return fail(400, "VALIDATION_ERROR", error.message);
    return mapError(error);
  }
};
