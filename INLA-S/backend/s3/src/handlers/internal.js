const { deleteQuotationObjects } = require("../services/quotationCleanup");
const { presignGeneratedObject } = require("../services/generatedObject");

/** Nguồn của event nội bộ do Lambda quotation gọi qua Lambda Invoke (không qua API Gateway). */
const INTERNAL_SOURCE = "inla.quotation";

/** Event nội bộ không có `routeKey`; event từ API Gateway luôn có, nên trình duyệt không gửi tới được nhánh này. */
function isInternalEvent(event) {
  return Boolean(event) && !event.routeKey && event.source === INTERNAL_SOURCE;
}

/**
 * `presignGeneratedObject` (gọi ĐỒNG BỘ): quotation xin URL PUT + GET cho PDF in form; trả `{ ok, putUrl, getUrl, ... }`.
 * Lỗi dữ liệu → `{ ok: false, error: "VALIDATION_ERROR" }`; lỗi S3/cấu hình ném ra để quotation nhận FunctionError (500).
 */
async function presignGenerated(event) {
  try {
    const result = await presignGeneratedObject({
      objectKey: event.objectKey,
      contentType: event.contentType,
      downloadFileName: event.downloadFileName,
    });
    return { ok: true, ...result };
  } catch (error) {
    if (error.name === "ValidationError") {
      console.error(JSON.stringify({ msg: "invalid presignGeneratedObject request", reason: error.message }));
      return { ok: false, error: "VALIDATION_ERROR" };
    }
    throw error;
  }
}

async function handle(event) {
  if (event.action === "presignGeneratedObject") return presignGenerated(event);
  if (event.action !== "deleteQuotationObjects") {
    console.error(JSON.stringify({ msg: "unknown internal action", action: event.action }));
    return { ok: false, error: "UNKNOWN_ACTION" };
  }
  try {
    const result = await deleteQuotationObjects(event.quotationCode);
    console.log(JSON.stringify({ msg: "quotation objects deleted", quotationCode: event.quotationCode, ...result }));
    return { ok: true, ...result };
  } catch (error) {
    // Dữ liệu sai thì thử lại cũng vô ích; lỗi S3 thì ném để Lambda thử lại.
    if (error.name === "ValidationError") {
      console.error(JSON.stringify({ msg: "invalid cleanup request", quotationCode: event.quotationCode }));
      return { ok: false, error: "VALIDATION_ERROR" };
    }
    throw error;
  }
}

module.exports = { handle, isInternalEvent, INTERNAL_SOURCE };
