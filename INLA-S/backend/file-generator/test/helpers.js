'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');

/** Fake S3 client serving objects from a map key -> Buffer|string; records requested keys. */
function fakeS3(objects) {
  const requested = [];
  return {
    requested,
    async send(cmd) {
      const key = cmd.input.Key;
      requested.push(key);
      if (!(key in objects)) {
        const e = new Error('The specified key does not exist.');
        e.name = 'NoSuchKey';
        throw e;
      }
      const buf = Buffer.isBuffer(objects[key]) ? objects[key] : Buffer.from(objects[key], 'utf8');
      return { Body: { transformToByteArray: async () => new Uint8Array(buf) } };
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

function amzDate(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function presignedUrl({ signedAt = new Date(), expires = 300, base = 'https://bucket.s3.amazonaws.com/out/x.pdf' } = {}) {
  return `${base}?X-Amz-Date=${amzDate(signedAt)}&X-Amz-Expires=${expires}&X-Amz-Signature=SECRETSIG`;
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
    data: SAMPLE_DATA,
    putUrl: presignedUrl(),
    contentType: 'application/pdf',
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

module.exports = { fakeS3, repoTemplates, presignedUrl, goodEvent, captureConsole, SAMPLE_DATA, TEMPLATES_DIR };
