const { json, fail } = require("../lib/http");
const { hasGroup } = require("../middleware/auth");
const { parseReportFilters } = require("../services/validation");
const reports = require("../services/reports");

/** Các nhóm được xem báo cáo (cùng `reportPatterns` của frontend `routeAccess.ts`). */
const REPORT_GROUPS = ["ADMIN", "DIRECTOR", "EXECUTOR", "ACCOUNTING"];

async function operations(event) {
  const filters = parseReportFilters(event.queryStringParameters || {});
  return json(200, await reports.getOperationsReport(event, filters));
}

async function business(event) {
  const filters = parseReportFilters(event.queryStringParameters || {});
  return json(200, await reports.getBusinessReport(event, filters));
}

async function departments(event) {
  if (!REPORT_GROUPS.some((group) => hasGroup(event, group))) {
    return fail(403, "FORBIDDEN", "Department performance reports are not available for your role.");
  }
  const filters = parseReportFilters(event.queryStringParameters || {});
  return json(200, await reports.getDepartmentsReport(event, filters));
}

async function resubmit(event) {
  const filters = parseReportFilters(event.queryStringParameters || {});
  return json(200, await reports.getResubmitReport(event, filters));
}

module.exports = { operations, business, departments, resubmit };
