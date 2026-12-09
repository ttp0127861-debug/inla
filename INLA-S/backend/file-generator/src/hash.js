'use strict';

const crypto = require('node:crypto');

/** JSON with object keys sorted at every level, so equal content always serializes the same. */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Hash of what decides the printed file: template name, the SHA-256 digests of the template file and its assets
 * (logo), and the data.
 * `printedAt` is left out on purpose: the printed time is the time of the first generation, so pressing print again
 * for the same content finds the same key. A new template or logo shipped in a deploy changes its digest, so the key changes too.
 */
function printHash({ templateName, digests, data }) {
  const stable = { ...data };
  delete stable.printedAt;
  return crypto.createHash('sha256').update(canonicalJson({ templateName, digests, data: stable })).digest('hex');
}

function printObjectKey(quotationCode, hash) {
  return `quotations/${quotationCode}/print/${hash}.pdf`;
}

module.exports = { canonicalJson, printHash, printObjectKey };
