const {
  isBucketAllowed,
  isObjectKeyAllowed,
  assertSafeObjectKey,
} = require("./storagePolicy");

const ACTIONS = new Set(["put", "get", "delete"]);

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
    return { action, bucket, objectKey, contentType, contentLength: length };
  }

  return { action, bucket, objectKey };
}

module.exports = { parsePresignRequest, ACTIONS };