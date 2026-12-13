const {
  isBucketAllowed,
  isObjectKeyAllowed,
  assertSafeObjectKey,
} = require("./storagePolicy");

const ACTIONS = new Set(["put", "get", "delete"]);

/** Giữ đồng bộ với `ATTACHMENT_MAX_BYTES`, `ATT_MIME`, `ATT_EXT` trong quotation/src/services/validation.js. */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MIME_EXTENSIONS = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "video/mp4": ["mp4"],
  "video/quicktime": ["mov"],
  "video/webm": ["webm"],
  "application/pdf": ["pdf"],
  "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
};

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function requireString(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw validationError(`${field} is required.`);
  }
  return value.trim();
}

function parsePresignRequest(body) {
  const action = requireString(body.action, "action").toLowerCase();
  if (!ACTIONS.has(action)) {
    throw validationError("action must be put, get, or delete.");
  }

  const bucket = requireString(body.bucket, "bucket");
  if (!isBucketAllowed(bucket)) {
    throw validationError("bucket is not allowed.");
  }

  const objectKey = requireString(body.objectKey, "objectKey");
  if (!assertSafeObjectKey(objectKey)) {
    throw validationError("objectKey is invalid.");
  }
  if (!isObjectKeyAllowed(objectKey)) {
    throw validationError("objectKey does not match an allowed prefix.");
  }

  if (action === "put") {
    const contentType = requireString(body.contentType, "contentType");
    const contentLength = body.contentLength;
    if (contentLength === undefined || contentLength === null) {
      throw validationError("contentLength is required for put.");
    }
    const length = Number(contentLength);
    if (!Number.isFinite(length) || !Number.isInteger(length) || length < 1) {
      throw validationError("contentLength must be a positive integer.");
    }
    if (length > MAX_UPLOAD_BYTES) {
      throw validationError(`contentLength must not exceed ${MAX_UPLOAD_BYTES} bytes.`);
    }
    const exts = MIME_EXTENSIONS[contentType.toLowerCase()];
    if (!exts) throw validationError("contentType is not allowed.");
    const fileName = objectKey.split("/").pop();
    const ext = fileName.includes(".") ? fileName.split(".").pop().toLowerCase() : "";
    if (!exts.includes(ext)) throw validationError("File extension does not match contentType.");
    return { action, bucket, objectKey, contentType, contentLength: length };
  }

  return { action, bucket, objectKey };
}

module.exports = { parsePresignRequest, ACTIONS, MAX_UPLOAD_BYTES };