const { json, fail } = require("../lib/http");
const { readBody } = require("../lib/request");
const { getPrincipal } = require("../middleware/auth");
const { TASK_TYPES } = require("../services/sla");
const slaConfig = require("../services/slaConfig");

/** ADM-001: chỉ ADMIN xem và sửa cấu hình SLA; role khác → 403. */
function requireAdmin(event) {
  if (getPrincipal(event).role !== "ADMIN") {
    return fail(403, "FORBIDDEN", "Only ADMIN can manage SLA configuration.");
  }
  return null;
}

async function list(event) {
  const denied = requireAdmin(event);
  if (denied) return denied;
  return json(200, await slaConfig.listSlaConfigurations());
}

async function create(event) {
  const denied = requireAdmin(event);
  if (denied) return denied;
  const input = slaConfig.parseSlaConfigurationInput(readBody(event));
  const configuration = await slaConfig.createSlaConfiguration(event, getPrincipal(event).username, input);
  return json(201, { configuration });
}

async function history(event) {
  const denied = requireAdmin(event);
  if (denied) return denied;
  const taskType = event.queryStringParameters?.taskType;
  if (taskType !== undefined && taskType !== "" && !TASK_TYPES.includes(taskType)) {
    return fail(400, "VALIDATION_ERROR", "Invalid taskType.");
  }
  return json(200, await slaConfig.listSlaConfigurationHistory(taskType || null));
}

module.exports = { list, create, history };
