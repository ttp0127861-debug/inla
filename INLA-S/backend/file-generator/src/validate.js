'use strict';

const TEMPLATE_NAME_RE = /^[A-Za-z0-9_-]{1,100}$/;
const SUPPORTED_CONTENT_TYPES = ['application/pdf'];
const MAX_DATA_JSON_CHARS = 1024 * 1024; // 1 MiB

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Parse X-Amz-Date (yyyyMMddTHHmmssZ) to epoch ms, or NaN.
 */
function parseAmzDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s || '');
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

/**
 * Check a presigned PUT URL. Returns null when usable, otherwise a reason string.
 */
function checkPutUrl(putUrl, nowMs) {
  let u;
  try {
    u = new URL(putUrl);
  } catch {
    return 'putUrl is not a valid URL';
  }
  if (u.protocol !== 'https:') return 'putUrl must be https';
  const signedAt = parseAmzDate(u.searchParams.get('X-Amz-Date'));
  const expires = Number(u.searchParams.get('X-Amz-Expires'));
  if (!Number.isFinite(signedAt) || !Number.isFinite(expires) || expires <= 0) {
    return 'putUrl is missing a valid X-Amz-Date / X-Amz-Expires';
  }
  if (nowMs >= signedAt + expires * 1000) return 'putUrl has expired';
  return null;
}

/** putUrl without query string (signature is a secret) for logs. */
function redactUrl(putUrl) {
  try {
    const u = new URL(putUrl);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return '[invalid-url]';
  }
}

/**
 * Validate the invoke event. Returns { ok: true, value } or { ok: false, reason }.
 */
function validatePayload(event, nowMs = Date.now()) {
  if (!isPlainObject(event)) return { ok: false, reason: 'event must be an object' };
  const { requestId, templateName, data, putUrl, contentType } = event;
  if (typeof templateName !== 'string' || !TEMPLATE_NAME_RE.test(templateName)) {
    return { ok: false, reason: 'templateName missing or invalid (allowed [A-Za-z0-9_-], 1..100 chars)' };
  }
  if (!isPlainObject(data)) return { ok: false, reason: 'data must be an object' };
  if (typeof putUrl !== 'string' || putUrl.length === 0) {
    return { ok: false, reason: 'putUrl must be a non-empty string' };
  }
  if (typeof contentType !== 'string' || !SUPPORTED_CONTENT_TYPES.includes(contentType)) {
    return { ok: false, reason: `contentType must be one of: ${SUPPORTED_CONTENT_TYPES.join(', ')}` };
  }
  let size;
  try {
    size = JSON.stringify(data).length;
  } catch {
    return { ok: false, reason: 'data is not serializable' };
  }
  if (size > MAX_DATA_JSON_CHARS) return { ok: false, reason: 'data too large' };
  const urlReason = checkPutUrl(putUrl, nowMs);
  if (urlReason) return { ok: false, reason: urlReason };
  return {
    ok: true,
    value: {
      requestId: typeof requestId === 'string' ? requestId : undefined,
      templateName,
      data,
      putUrl,
      contentType,
    },
  };
}

module.exports = {
  TEMPLATE_NAME_RE,
  SUPPORTED_CONTENT_TYPES,
  MAX_DATA_JSON_CHARS,
  validatePayload,
  checkPutUrl,
  redactUrl,
  parseAmzDate,
};
