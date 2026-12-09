'use strict';

const path = require('node:path');
const PdfPrinter = require('pdfmake');
const { fillPageTokens } = require('./engine');

const FONT_DIR = path.join(__dirname, '..', 'fonts');
const FONTS = {
  NotoSans: {
    normal: path.join(FONT_DIR, 'NotoSans-Regular.ttf'),
    bold: path.join(FONT_DIR, 'NotoSans-Bold.ttf'),
    italics: path.join(FONT_DIR, 'NotoSans-Italic.ttf'),
    bolditalics: path.join(FONT_DIR, 'NotoSans-BoldItalic.ttf'),
  },
};

let printer;
function getPrinter() {
  if (!printer) printer = new PdfPrinter(FONTS);
  return printer;
}

/**
 * Prepare a docDefinition (plain data) for pdfmake: default font, page-number
 * header/footer ({{page}} / {{pages}} tokens become per-page functions).
 */
function prepareDocDefinition(def) {
  const out = { ...def };
  out.defaultStyle = { ...(def.defaultStyle || {}) };
  if (!out.defaultStyle.font) out.defaultStyle.font = 'NotoSans';
  for (const key of ['header', 'footer']) {
    if (out[key] !== undefined && typeof out[key] !== 'function') {
      const node = out[key];
      out[key] = (currentPage, pageCount) => fillPageTokens(node, currentPage, pageCount);
    }
  }
  return out;
}

/** Render docDefinition to a PDF Buffer. */
function renderPdf(def) {
  const doc = getPrinter().createPdfKitDocument(prepareDocDefinition(def));
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

module.exports = { renderPdf, prepareDocDefinition, FONTS };
