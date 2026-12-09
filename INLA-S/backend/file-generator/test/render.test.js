'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadTemplate } = require('../src/templates');
const { expandTemplate } = require('../src/engine');
const { renderPdf, FONTS } = require('../src/render');
const { fakeS3, repoTemplates, SAMPLE_DATA, TEMPLATES_DIR } = require('./helpers');

async function build(name, data = SAMPLE_DATA) {
  const client = fakeS3(repoTemplates());
  const tpl = await loadTemplate({ client, bucket: 'b', prefix: 'templates/', templateName: name });
  const def = expandTemplate(tpl, data);
  return { tpl, def, pdf: await renderPdf(def) };
}

function mediaBoxes(pdf) {
  const s = pdf.toString('latin1');
  return [...s.matchAll(/\/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

const FORMS = [
  ['BM02-QT01-BH', 'landscape', 'YÊU CẦU BÁO GIÁ'],
  ['FORM-QA', 'landscape', 'QUY ĐỊNH TIÊU CHUẨN KỸ THUẬT'],
  ['BM03-QT02-LTM', 'portrait', 'QUY ĐỊNH PHƯƠNG ÁN SẢN XUẤT CHUẨN'],
];

for (const [name, orientation, title] of FORMS) {
  test(`template ${name}: PDF hợp lệ, ${orientation}`, async () => {
    const { tpl, def, pdf } = await build(name);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.length > 5000);
    assert.equal(tpl.$assets, undefined, '$assets bị bỏ khỏi docDefinition');
    assert.match(tpl.images.logo, /^data:image\/png;base64,/);
    assert.equal(def.pageOrientation, orientation);
    const boxes = mediaBoxes(pdf);
    assert.ok(boxes.length >= 1);
    for (const [w, h] of boxes) {
      if (orientation === 'landscape') assert.ok(w > h, `${w}x${h}`);
      else assert.ok(h > w, `${w}x${h}`);
    }
    assert.ok(JSON.stringify(def).includes(title));
    assert.ok(JSON.stringify(def).includes('QT-2026-0001'));
    assert.ok(JSON.stringify(def).includes('Thùng carton 3 lớp sóng B'));
  });
}

test('nhiều SKU -> nhiều trang, mọi trang giữ hướng', async () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ lineNumber: i + 1, productName: `Sản phẩm số ${i + 1}` }));
  const { pdf } = await build('BM02-QT01-BH', { ...SAMPLE_DATA, lines });
  const boxes = mediaBoxes(pdf);
  assert.ok(boxes.length >= 2);
  assert.ok(boxes.every(([w, h]) => w > h));
});

test('data rỗng (không có lines) vẫn render được', async () => {
  const { pdf } = await build('BM03-QT02-LTM', {});
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('font Noto Sans phủ đủ tiếng Việt có dấu', () => {
  let fontkit;
  try {
    fontkit = require('fontkit');
  } catch {
    try {
      fontkit = require('@foliojs-fork/fontkit');
    } catch {
      return; // không truy cập được fontkit từ test: bỏ qua phần kiểm glyph
    }
  }
  const text = 'PHIẾU BÀN GIAO KỸ THUẬT – Ngày tháng năm ĐđƠơƯư ẮẰẲẴẶ ắằẳẵặ ẾỀỂỄỆ ỐỒỔỖỘ ỨỪỬỮỰ ỲÝỶỸỴ …·';
  for (const file of Object.values(FONTS.NotoSans)) {
    assert.ok(fs.existsSync(file), file);
    const font = fontkit.openSync(file);
    for (const ch of text) {
      if (ch === ' ') continue;
      assert.ok(font.hasGlyphForCodePoint(ch.codePointAt(0)), `${path.basename(file)} thiếu glyph ${ch}`);
    }
  }
});

test('docDefinition đặt font NotoSans mặc định và footer có số trang', async () => {
  const { prepareDocDefinition } = require('../src/render');
  const p = prepareDocDefinition({ content: ['x'], footer: { text: 'Trang {{page}} / {{pages}}' } });
  assert.equal(p.defaultStyle.font, 'NotoSans');
  assert.deepEqual(p.footer(2, 5), { text: 'Trang 2 / 5' });
  assert.equal(prepareDocDefinition({ content: [], defaultStyle: { font: 'NotoSans', fontSize: 8 } }).defaultStyle.fontSize, 8);
  assert.ok(fs.existsSync(path.join(TEMPLATES_DIR, 'assets', 'logo-laprint.png')));
});
