const { fail } = require("../lib/http");

function splitEnvList(name) {
  const raw = process.env[name];
  if (!raw || !String(raw).trim()) return [];
  return String(raw)
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function allowedBuckets() {
  const fromList = splitEnvList("ALLOWED_BUCKETS");
  if (fromList.length) return fromList;
  const single = (process.env.ATTACHMENTS_BUCKET || "").trim();
  return single ? [single] : [];
}

function allowedKeyPrefixes() {
  return splitEnvList("ALLOWED_KEY_PREFIXES");
}

function storageEnvFailure() {
  const buckets = allowedBuckets();
  if (!buckets.length) {
    return fail(
      500,
      "INTERNAL_ERROR",
      "Storage is not configured: set ALLOWED_BUCKETS or ATTACHMENTS_BUCKET."
    );
  }
  const prefixes = allowedKeyPrefixes();
  if (!prefixes.length) {
    return fail(500, "INTERNAL_ERROR", "Storage is not configured: set ALLOWED_KEY_PREFIXES.");
  }
  if (!(process.env.QUOTATION_LAMBDA_NAME || "").trim()) {
    return fail(500, "INTERNAL_ERROR", "Storage is not configured: set QUOTATION_LAMBDA_NAME.");
  }
  return null;
}

function isBucketAllowed(bucket) {
  return allowedBuckets().includes(bucket);
}

function isObjectKeyAllowed(objectKey) {
  const prefixes = allowedKeyPrefixes();
  if (!prefixes.length) return false;
  return prefixes.some((prefix) => objectKey.startsWith(prefix));
}

/** Reject leading slash, control chars, and Windows-style separators. */
const UNSAFE_KEY = /[\x00-\x1f\\]|^\//;

function assertSafeObjectKey(objectKey) {
  if (!objectKey || typeof objectKey !== "string") return false;
  // Traversal = cả một đoạn là `.`/`..`; tên tệp chứa «..» (vd. `a..pdf`) vẫn hợp lệ.
  if (UNSAFE_KEY.test(objectKey) || objectKey.split("/").some((s) => s === "." || s === "..")) {
    return false;
  }
  return objectKey.trim().length > 0;
}

module.exports = {
  allowedBuckets,
  allowedKeyPrefixes,
  storageEnvFailure,
  isBucketAllowed,
  isObjectKeyAllowed,
  assertSafeObjectKey,
};