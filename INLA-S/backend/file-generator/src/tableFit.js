'use strict';

/**
 * Bảng `autoFit` (như Excel autofit): tự tính bề rộng cột theo nội dung để cả bảng vừa vùng in,
 * và (khi `valign: "middle"`) canh giữa dọc từng ô (pdfmake 0.2 không có canh giữa dọc).
 *
 * - `widths[j]` = "auto" (cột vừa nội dung) hoặc số (bề rộng nội dung tối đa của cột; chữ dài hơn thì tự xuống dòng,
 *   dùng cho cột như Kết cấu giấy cần ép xuống dòng).
 * - Mỗi cột có bề rộng nhỏ nhất = từ (đoạn sau dấu cách / dấu «-») dài nhất, nên không bao giờ tràn chữ sang cột bên.
 * - Thiếu thư viện đo chữ thì trả nguyên node (pdfmake tự xử lý "auto").
 */

let fontkit = null;
try {
  fontkit = require('@foliojs-fork/fontkit');
} catch {
  try {
    fontkit = require('fontkit');
  } catch {
    fontkit = null;
  }
}

const fontCache = new Map();
function openFont(file) {
  if (!fontCache.has(file)) fontCache.set(file, fontkit.openSync(file));
  return fontCache.get(file);
}

/** Bề rộng chuỗi (pt) ở cỡ chữ `size`; ký tự Noto Sans thiếu glyph (≤ ≥ …) đo bằng font toán như lúc in. */
function textWidth(str, size, bold, fonts) {
  if (!str) return 0;
  const main = openFont(bold ? fonts.NotoSans.bold : fonts.NotoSans.normal);
  const math = openFont(fonts.NotoSansMath.normal);
  let total = 0;
  let run = '';
  let runFont = main;
  const flush = () => {
    if (run) total += (runFont.layout(run).advanceWidth / runFont.unitsPerEm) * size;
    run = '';
  };
  for (const ch of str) {
    const f = main.hasGlyphForCodePoint(ch.codePointAt(0)) ? main : math;
    if (f !== runFont) { flush(); runFont = f; }
    run += ch;
  }
  flush();
  return total;
}

function lineHeight(size, bold, fonts) {
  const f = openFont(bold ? fonts.NotoSans.bold : fonts.NotoSans.normal);
  return ((f.ascent - f.descent) / f.unitsPerEm) * size;
}

/** Chuỗi hiển thị + in đậm + cỡ chữ của một ô; null nếu ô không có text. */
function cellInfo(cell, tableSize, defaultSize) {
  if (!cell || typeof cell !== 'object') return null;
  let bold = !!cell.bold;
  const flat = (t) => {
    if (t === null || t === undefined) return '';
    if (typeof t === 'string' || typeof t === 'number') return String(t);
    if (Array.isArray(t)) return t.map(flat).join('');
    if (typeof t === 'object') { if (t.bold) bold = true; return flat(t.text); }
    return '';
  };
  if (!('text' in cell)) return null;
  return { str: flat(cell.text), bold, size: cell.fontSize || tableSize || defaultSize };
}

/**
 * Tách đoạn thành các "token" = từ cách nhau bởi dấu cách. Không cắt tại «-»: pdfmake đưa cả cụm «gsm-Sóng» xuống
 * dòng dưới nếu không vừa (đã kiểm với bản in thật), nên bề rộng nhỏ nhất và số dòng tính theo cụm nguyên.
 */
function tokens(paragraph) {
  return paragraph.split(' ').filter(Boolean).map((seg, i) => ({ seg, space: i > 0 }));
}

function lineCount(str, width, size, bold, fonts) {
  let lines = 0;
  const space = textWidth(' ', size, bold, fonts);
  for (const para of str.split('\n')) {
    lines += 1;
    let cur = 0;
    for (const t of tokens(para)) {
      const w = textWidth(t.seg, size, bold, fonts);
      const add = (cur > 0 && t.space ? space : 0) + w;
      if (cur > 0 && cur + add > width + 0.01) { lines += 1; cur = w; } else cur += add;
    }
  }
  return lines;
}

const SAFETY = 1.5; // dư vài pt để chênh lệch đo chữ không làm xuống dòng ngoài ý muốn

function fitAutoTable(node, { avail, pad, line, fonts, defaultSize }) {
  const { autoFit, valign, ...rest } = node;
  if (!fontkit) return { ...rest, table: { ...node.table, widths: node.table.widths.map((w) => (typeof w === 'number' ? w : 'auto')) } };
  const { table } = node;
  const n = table.widths.length;
  const tableSize = node.fontSize;
  const rows = table.body;
  const info = rows.map((row) => row.map((c) => cellInfo(c, tableSize, defaultSize)));

  const minW = Array(n).fill(0);
  const maxW = Array(n).fill(0);
  info.forEach((row) => row.forEach((ci, j) => {
    if (!ci || !ci.str) return;
    for (const para of ci.str.split('\n')) {
      maxW[j] = Math.max(maxW[j], textWidth(para, ci.size, ci.bold, fonts));
      for (const t of tokens(para)) minW[j] = Math.max(minW[j], textWidth(t.seg, ci.size, ci.bold, fonts));
    }
  }));
  const isAuto = table.widths.map((w) => typeof w !== 'number');
  for (let j = 0; j < n; j += 1) {
    minW[j] += SAFETY;
    maxW[j] = isAuto[j] ? maxW[j] + SAFETY : Math.max(table.widths[j], minW[j]);
  }

  const target = avail - n * 2 * pad - (n + 1) * line;
  const sumMax = maxW.reduce((a, b) => a + b, 0);
  const sumMin = minW.reduce((a, b) => a + b, 0);
  let widths;
  if (sumMax <= target) {
    const autoSum = maxW.reduce((a, b, j) => a + (isAuto[j] ? b : 0), 0);
    const extra = autoSum > 0 ? target - sumMax : 0;
    widths = maxW.map((w, j) => (isAuto[j] ? w + (extra * w) / autoSum : w));
  } else if (sumMin <= target) {
    const k = (target - sumMin) / (sumMax - sumMin);
    widths = minW.map((w, j) => w + (maxW[j] - w) * k);
  } else {
    widths = minW.map((w) => (w * target) / sumMin);
  }
  widths = widths.map((w) => Math.floor(w * 100) / 100);

  let body = rows;
  if (valign === 'middle') {
    body = rows.map((row, i) => {
      const heights = row.map((cell, j) => {
        const ci = info[i][j];
        if (!ci || !ci.str) return 0;
        return lineCount(ci.str, widths[j], ci.size, ci.bold, fonts) * lineHeight(ci.size, ci.bold, fonts);
      });
      const tallest = Math.max(...heights);
      return row.map((cell, j) => {
        const top = (tallest - heights[j]) / 2;
        if (!heights[j] || top < 0.25) return cell;
        const m = cell.margin || [0, 0, 0, 0];
        return { ...cell, margin: [m[0], m[1] + top, m[2], m[3]] };
      });
    });
  }
  return { ...rest, table: { ...table, widths, body } };
}

module.exports = { fitAutoTable, textWidth, lineCount, lineHeight };
