'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TEMPLATES_DIR = path.join(__dirname, '..', 'src', 'print-templates');

const crypto = require('node:crypto');

/**
 * Fake storage (the contract of src/storage.js, only the s3 Lambda side): `exists` and `putPdf` over a map key -> Buffer.
 * Records stored PDFs in `puts` and every exists call in `requested`.
 */
function fakeStorage(objects = {}) {
  const requested = [];
  const puts = [];
  return {
    requested,
    puts,
    objects,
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

/** Fake template source over a map relPath -> Buffer|string; `read` returns null when missing. Records `requested`. */
function fakeSource(files) {
  const requested = [];
  return {
    requested,
    files,
    read(rel) {
      requested.push(rel);
      if (!(rel in files)) return null;
      return Buffer.isBuffer(files[rel]) ? files[rel] : Buffer.from(files[rel], 'utf8');
    },
  };
}

/** Files map from the repo templates dir (src/print-templates), keyed by the path relative to it. */
function repoTemplates() {
  const objects = {};
  for (const f of fs.readdirSync(TEMPLATES_DIR)) {
    if (f.endsWith('.json')) objects[f] = fs.readFileSync(path.join(TEMPLATES_DIR, f));
  }
  objects['assets/logo-laprint.png'] = fs.readFileSync(path.join(TEMPLATES_DIR, 'assets', 'logo-laprint.png'));
  for (const f of fs.readdirSync(path.join(TEMPLATES_DIR, 'assets', 'pallet'))) {
    objects['assets/pallet/' + f] = fs.readFileSync(path.join(TEMPLATES_DIR, 'assets', 'pallet', f));
  }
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

module.exports = { fakeStorage, fakeSource, repoTemplates, goodEvent, captureConsole, SAMPLE_DATA, TEMPLATES_DIR };
