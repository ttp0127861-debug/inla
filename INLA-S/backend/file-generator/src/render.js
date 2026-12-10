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
  // Noto Sans không có ký hiệu toán (≥ ≤ ≈ ≠ → …): các ký tự đó được tách thành đoạn dùng font này.
  NotoSansMath: {
    normal: path.join(FONT_DIR, 'NotoSansMath-Regular.ttf'),
    bold: path.join(FONT_DIR, 'NotoSansMath-Regular.ttf'),
    italics: path.join(FONT_DIR, 'NotoSansMath-Regular.ttf'),
    bolditalics: path.join(FONT_DIR, 'NotoSansMath-Regular.ttf'),
  },
};

// Mũi tên (U+2190–21FF) và toán tử (U+2200–22FF).
const MATH_RUN_RE = /([\u2190-\u22FF]+)/;

/** Tách chuỗi thành các đoạn; đoạn ký hiệu toán gắn font NotoSansMath. Không có ký hiệu → trả nguyên chuỗi. */
function splitMathRuns(str) {
  if (!MATH_RUN_RE.test(str)) return [str];
  return str.split(MATH_RUN_RE).filter(Boolean).map((part) => (MATH_RUN_RE.test(part) ? { text: part, font: 'NotoSansMath' } : part));
}

/** Duyệt docDefinition: mọi `text` (chuỗi hoặc mảng đoạn) có ký hiệu toán được tách đoạn. Không sửa input. */
function applyMathFont(node) {
  if (Array.isArray(node)) return node.map(applyMathFont);
  if (node === null || typeof node !== 'object') return node;
  const out = {};
  for (const key of Object.keys(node)) {
    const v = node[key];
    if (key === 'text' && typeof v === 'string') { const runs = splitMathRuns(v); out[key] = runs.length === 1 ? runs[0] : runs; }
    else if (key === 'text' && Array.isArray(v)) {
      out[key] = v.flatMap((item) => (typeof item === 'string' ? splitMathRuns(item) : [applyMathFont(item)]));
    } else out[key] = applyMathFont(v);
  }
  return out;
}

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
  const out = { ...def, content: applyMathFont(def.content) };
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

/** Bảng lưới nhỏ gọn (lề ô 2pt, nét 0.5pt) cho bảng nhiều cột; template gọi bằng `layout: "compactGrid"`. */
const TABLE_LAYOUTS = {
  compactGrid: {
    hLineWidth: () => 0.5,
    vLineWidth: () => 0.5,
    paddingLeft: () => 2,
    paddingRight: () => 2,
    paddingTop: () => 2,
    paddingBottom: () => 2,
  },
};

/** Render docDefinition to a PDF Buffer. */
function renderPdf(def) {
  const doc = getPrinter().createPdfKitDocument(prepareDocDefinition(def), { tableLayouts: TABLE_LAYOUTS });
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

module.exports = { renderPdf, prepareDocDefinition, applyMathFont, FONTS };
