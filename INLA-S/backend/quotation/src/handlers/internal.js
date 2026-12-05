const { checkStorageAccess } = require("../services/storageAccess");

/** Nguồn của event nội bộ do Lambda s3 gọi qua Lambda Invoke (không qua API Gateway). */
const INTERNAL_SOURCE = "inla.s3";

/** Event nội bộ không có `routeKey`; event từ API Gateway luôn có, nên trình duyệt không gửi tới được nhánh này. */
function isInternalEvent(event) {
  return Boolean(event) && !event.routeKey && event.source === INTERNAL_SOURCE;
}

/** Trả `{ allowed }` cho Lambda s3. Lỗi DB ném ra để s3 nhận FunctionError và trả 500, không thành 404. */
async function handle(event) {
  if (event.action !== "checkStorageAccess") {
    console.error(JSON.stringify({ msg: "unknown internal action", action: event.action }));
    return { allowed: false, error: "UNKNOWN_ACTION" };
  }
  return { allowed: await checkStorageAccess(event) };
}

module.exports = { handle, isInternalEvent, INTERNAL_SOURCE };
