'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');

const crypto = require('node:crypto');

/**
 * Fake storage (the contract of src/storage.js) over a map key -> Buffer|string. getObject returns null when missing.
 * Records requested template keys (`requested`, every getObject/exists) and stored PDFs (`puts`).
 */
function fakeStorage(objects) {
  const requested = [];
  const puts = [];
  const etagOf = (buf) => `"${crypto.createHash('md5').update(buf).digest('hex')}"`;
  const toBuf = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v, 'utf8'));
  return {
    requested,
    puts,
    objects,
    async getObject(key) {
      requested.push(key);
      if (!(key in objects)) return null;
      const bytes = toBuf(objects[key]);
      return { bytes, etag: etagOf(bytes) };
    },
    async exists(key) {
      requested.push(key);
      return key in objects;
    },
    async putPdf(key, body) {
      puts.push({ key, body });
      objects[key] = body;
    },
  };
}

/** Objects map from the repo templates dir, under the prefix `templates/`. */
function repoTemplates() {
  const objects = {};
  for (const f of fs.readdirSync(TEMPLATES_DIR)) {
    if (f.endsWith('.json')) objects[`templates/${f}`] = fs.readFileSync(path.join(TEMPLATES_DIR, f));
  }
  objects['templates/assets/logo-laprint.png'] = fs.readFileSync(path.join(TEMPLATES_DIR, 'assets', 'logo-laprint.png'));
  return objects;
}

const SAMPLE_DATA = {
  quotationCode: 'QT-2026-0001',
  printedAt: '09/12/2026 10:30',
  lines: [
    { lineNumber: 1, productName: 'Thùng carton 3 lớp sóng B' },
    { lineNumber: 2, productName: 'Hộp pizza – Ký hiệu đặc biệt ẮẰẲẴẶ' },
  ],
};

function goodEvent(over = {}) {
  return {
    requestId: 'req-1',
    templateName: 'BM02-QT01-BH',
    quotationCode: 'QUO-261209-247-032',
    data: SAMPLE_DATA,
    ...over,
  };
}

/** Capture console.error/log lines during fn. */
async function captureConsole(fn) {
  const errors = [];
  const logs = [];
  const e = console.error;
  const l = console.log;
  console.error = (...a) => errors.push(a.join(' '));
  console.log = (...a) => logs.push(a.join(' '));
  try {
    await fn();
  } finally {
    console.error = e;
    console.log = l;
  }
  return { errors, logs };
}

module.exports = { fakeStorage, repoTemplates, goodEvent, captureConsole, SAMPLE_DATA, TEMPLATES_DIR };
