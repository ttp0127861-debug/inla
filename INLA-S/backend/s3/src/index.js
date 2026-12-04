const { fail, mapError } = require("./lib/http");
const { requireAuthenticated } = require("./middleware/auth");
const { storageEnvFailure } = require("./services/storagePolicy");
const presign = require("./handlers/presign");
const internal = require("./handlers/internal");

exports.handler = async (event) => {
  // Lambda quotation gọi trực tiếp (xóa nháp → dọn file); lỗi S3 ném ra để Lambda thử lại, không đổi thành HTTP.
  if (internal.isInternalEvent(event)) return internal.handle(event);
  try {
    const key = event.routeKey;
    if (key === "POST /storage/presign") {
      const denied = requireAuthenticated(event);
      if (denied) return denied;
      const configErr = storageEnvFailure();
      if (configErr) return configErr;
      // await để lỗi validation (ValidationError) rơi vào catch bên dưới → 400, không thành 500.
      return await presign.handle(event);
    }
    return fail(404, "NOT_FOUND", "Route not found.");
  } catch (error) {
    if (error.name === "ValidationError") return fail(400, "VALIDATION_ERROR", error.message);
    return mapError(error);
  }
};