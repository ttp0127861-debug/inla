'use strict';

const path = require('node:path');
const PdfPrinter = require('pdfmake');
const { fillPageTokens } = require('./engine');
const { fitAutoTable } = require('./tableFit');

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
  const out = { ...def, content: fitTableWidths(fitAutoTables(applyMathFont(def.content), def), def) };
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

const GRID_PAD = 2;
const GRID_LINE = 0.5;

/** Bảng lưới nhỏ gọn (lề ô 2pt, nét 0.5pt) cho bảng nhiều cột; template gọi bằng `layout: "compactGrid"`. */
const TABLE_LAYOUTS = {
  compactGrid: {
    hLineWidth: () => GRID_LINE,
    vLineWidth: () => GRID_LINE,
    paddingLeft: () => GRID_PAD,
    paddingRight: () => GRID_PAD,
    paddingTop: () => GRID_PAD,
    paddingBottom: () => GRID_PAD,
  },
};

/** Bảng zebra: như compactGrid, hàng dữ liệu chẵn tô nền nhạt (ô có fillColor riêng, ví dụ header, giữ màu của nó). */
TABLE_LAYOUTS.zebraGrid = {
  ...TABLE_LAYOUTS.compactGrid,
  fillColor: (rowIndex, node) => (rowIndex >= node.table.headerRows && (rowIndex - node.table.headerRows) % 2 === 1 ? '#f2f2f2' : null),
};

const PAGE_SIZES = { A4: [595.28, 841.89] };

/** Bề rộng vùng in (pt) = bề rộng trang trừ lề trái/phải; null nếu khổ trang lạ. */
function usableWidth(def) {
  const size = PAGE_SIZES[def.pageSize];
  if (!size) return null;
  const page = def.pageOrientation === 'landscape' ? Math.max(...size) : Math.min(...size);
  const m = def.pageMargins;
  let left = 40;
  let right = 40;
  if (typeof m === 'number') left = right = m;
  else if (Array.isArray(m) && m.length === 2) left = right = m[0];
  else if (Array.isArray(m) && m.length === 4) [left, , right] = m;
  return page - left - right;
}

/** Bảng cấp cao có `autoFit: true`: tự tính bề rộng cột theo nội dung (xem tableFit.js). */
function fitAutoTables(content, def) {
  const avail = usableWidth(def);
  if (avail === null || !Array.isArray(content)) return content;
  const defaultSize = (def.defaultStyle && def.defaultStyle.fontSize) || 12;
  return content.map((node) => (node && node.autoFit && node.table
    ? fitAutoTable(node, { avail, pad: GRID_PAD, line: GRID_LINE, fonts: FONTS, defaultSize })
    : node));
}

/**
 * pdfmake cộng lề ô và nét kẻ NGOÀI `widths`, nên tổng `widths` bằng vùng in vẫn tràn trang.
 * Bảng `compactGrid` ở cấp cao nhất có widths toàn số mà tràn thì co đều các cột cho vừa vùng in
 * (không bao giờ nới ra). Bảng khác, khổ trang lạ, widths có `*`/auto: giữ nguyên.
 */
function fitTableWidths(content, def) {
  const avail = usableWidth(def);
  if (avail === null || !Array.isArray(content)) return content;
  return content.map((node) => {
    const widths = node && (node.layout === 'compactGrid' || node.layout === 'zebraGrid') && node.table ? node.table.widths : null;
    if (!Array.isArray(widths) || !widths.every((w) => typeof w === 'number')) return node;
    const n = widths.length;
    const target = avail - n * 2 * GRID_PAD - (n + 1) * GRID_LINE;
    const sum = widths.reduce((a, b) => a + b, 0);
    if (sum <= target) return node;
    const k = target / sum;
    return { ...node, table: { ...node.table, widths: widths.map((w) => Math.floor(w * k * 100) / 100) } };
  });
}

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

module.exports = { renderPdf, prepareDocDefinition, applyMathFont, fitTableWidths, fitAutoTables, FONTS };
