function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function fail(statusCode, code, message) {
  return json(statusCode, { error: { code, message } });
}

function noContent() {
  return { statusCode: 204, headers: {}, body: "" };
}

// Lỗi giá trị không lưu được vào kiểu cột (sai định dạng số/uuid, tràn số, chuỗi quá dài).
const PG_DATA_EXCEPTION_CODES = new Set(["22P02", "22003", "22001", "22007", "22008"]);

/**
 * Message do trigger rule của DB tự viết (`RAISE EXCEPTION`, SQLSTATE P0001), không chứa câu SQL.
 * Trigger `assert_quotation_submitted_rules` (migration 043) báo rule non-draft bị vi phạm khi rời nháp.
 */
function triggerMessage(error) {
  const msg = typeof error.message === "string" ? error.message.trim() : "";
  if (!msg || msg.length > 300) return "Quotation data violates a business rule.";
  return msg;
}

function mapError(error) {
  console.error(error.name || "Error", error.code || "", error.message);
  if (error.code === "23505") {
    return fail(409, "CONFLICT", "A conflicting record already exists.");
  }
  if (error.code === "23503") {
    return fail(400, "VALIDATION_ERROR", "Invalid customer or contact reference.");
  }
  if (error.code === "23514" || error.code === "23502") {
    return fail(400, "VALIDATION_ERROR", "Quotation data violates a database constraint.");
  }
  // Không có phiên bản cấu hình SLA hiệu lực khi tạo task (`057` `sla_task_hours`, SLA §9.4).
  if (error.code === "P0001" && String(error.message || "").startsWith("SLA_CONFIGURATION_MISSING")) {
    return fail(409, "SLA_CONFIGURATION_MISSING", "Không thể tạo công việc vì cấu hình SLA chưa đầy đủ. Vui lòng liên hệ Quản trị viên.");
  }
  if (error.code === "P0001") {
    return fail(400, "VALIDATION_ERROR", triggerMessage(error));
  }
  if (PG_DATA_EXCEPTION_CODES.has(error.code)) {
    return fail(400, "VALIDATION_ERROR", "A value does not fit its field type or size.");
  }
  return fail(500, "INTERNAL_ERROR", "Unexpected error.");
}

module.exports = { json, fail, noContent, mapError };
