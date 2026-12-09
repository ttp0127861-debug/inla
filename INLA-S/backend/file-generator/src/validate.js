'use strict';

const TEMPLATE_NAME_RE = /^[A-Za-z0-9_-]{1,100}$/;
/** Same shape as the quotation code in the s3 module key rule (`quotations/{code}/print/{hash}.pdf`). */
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-\d{2,3}$/;
const MAX_DATA_JSON_CHARS = 1024 * 1024; // 1 MiB

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Validate the invoke event. Returns { ok: true, value } or { ok: false, reason }.
 */
function validatePayload(event) {
  if (!isPlainObject(event)) return { ok: false, reason: 'event must be an object' };
  const { requestId, templateName, quotationCode, data } = event;
  if (typeof templateName !== 'string' || !TEMPLATE_NAME_RE.test(templateName)) {
    return { ok: false, reason: 'templateName missing or invalid (allowed [A-Za-z0-9_-], 1..100 chars)' };
  }
  if (typeof quotationCode !== 'string' || !QUOTATION_CODE_RE.test(quotationCode)) {
    return { ok: false, reason: 'quotationCode missing or invalid (QUO-YYMMDD-XXX-NN[N])' };
  }
  if (!isPlainObject(data)) return { ok: false, reason: 'data must be an object' };
  let size;
  try {
    size = JSON.stringify(data).length;
  } catch {
    return { ok: false, reason: 'data is not serializable' };
  }
  if (size > MAX_DATA_JSON_CHARS) return { ok: false, reason: 'data too large' };
  return {
    ok: true,
    value: {
      requestId: typeof requestId === 'string' ? requestId : undefined,
      templateName,
      quotationCode,
      data,
    },
  };
}

module.exports = {
  TEMPLATE_NAME_RE,
  QUOTATION_CODE_RE,
  MAX_DATA_JSON_CHARS,
  validatePayload,
};
