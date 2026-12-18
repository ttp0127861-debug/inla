const { deleteQuotationObjects } = require("../services/quotationCleanup");
const { copyQuotationObjects } = require("../services/copyObjects");
const {
  presignGeneratedDownload,
  generatedObjectExists,
  putGeneratedObject,
} = require("../services/generatedObject");

/**
 * Event nội bộ do Lambda khác gọi qua Lambda Invoke (không qua API Gateway). Mỗi nguồn chỉ được gọi các action của mình.
 * `source` chỉ là nhãn; người gọi thật được giới hạn bởi quyền `lambda:InvokeFunction` trong IAM (terraform).
 */
const SOURCE_QUOTATION = "inla.quotation";
const SOURCE_FILE_GENERATOR = "inla.file-generator";
const ACTIONS_BY_SOURCE = {
  [SOURCE_QUOTATION]: new Set(["deleteQuotationObjects", "presignGeneratedDownload", "copyQuotationObjects"]),
  [SOURCE_FILE_GENERATOR]: new Set(["generatedObjectExists", "putGeneratedObject"]),
};
/** Giữ tên cũ cho nơi đang import. */
const INTERNAL_SOURCE = SOURCE_QUOTATION;

/** Event nội bộ không có `routeKey`; event từ API Gateway luôn có, nên trình duyệt không gửi tới được nhánh này. */
function isInternalEvent(event) {
  return Boolean(event) && !event.routeKey && Object.hasOwn(ACTIONS_BY_SOURCE, event.source);
}

/**
 * Chạy một action đồng bộ. Lỗi dữ liệu → `{ ok: false, error: "VALIDATION_ERROR" }`; lỗi S3/cấu hình ném ra để
 * người gọi nhận FunctionError. `run` trả object kết quả (gộp vào `{ ok: true, ... }`).
 */
async function runSync(event, run) {
  try {
    return { ok: true, ...(await run()) };
  } catch (error) {
    if (error.name === "ValidationError") {
      console.error(JSON.stringify({ msg: "invalid internal request", action: event.action, reason: error.message }));
      return { ok: false, error: "VALIDATION_ERROR" };
    }
    throw error;
  }
}

async function deleteObjects(event) {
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

async function handle(event) {
  const allowed = ACTIONS_BY_SOURCE[event.source];
  if (!allowed || !allowed.has(event.action)) {
    console.error(JSON.stringify({ msg: "unknown internal action", source: event.source, action: event.action }));
    return { ok: false, error: "UNKNOWN_ACTION" };
  }
  switch (event.action) {
    case "presignGeneratedDownload":
      return runSync(event, () =>
        presignGeneratedDownload({ objectKey: event.objectKey, downloadFileName: event.downloadFileName })
      );
    case "copyQuotationObjects":
      return runSync(event, () =>
        copyQuotationObjects({ sourceCode: event.sourceCode, targetCode: event.targetCode, files: event.files })
      );
    case "generatedObjectExists":
      return runSync(event, () => generatedObjectExists({ objectKey: event.objectKey }));
    case "putGeneratedObject":
      return runSync(event, () => putGeneratedObject({ objectKey: event.objectKey, bodyBase64: event.bodyBase64 }));
    default:
      return deleteObjects(event);
  }
}

module.exports = { handle, isInternalEvent, INTERNAL_SOURCE, SOURCE_QUOTATION, SOURCE_FILE_GENERATOR };
