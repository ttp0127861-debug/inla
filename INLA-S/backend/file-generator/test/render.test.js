'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadTemplate } = require('../src/templates');
const { expandTemplate } = require('../src/engine');
const { renderPdf, FONTS } = require('../src/render');
const { fakeSource, repoTemplates, SAMPLE_DATA, TEMPLATES_DIR } = require('./helpers');

async function build(name, data = SAMPLE_DATA) {
  const source = fakeSource(repoTemplates());
  const tpl = loadTemplate({ source, templateName: name });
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
    if (name !== 'BM03-QT02-LTM') assert.ok(JSON.stringify(def).includes('Thùng carton 3 lớp sóng B'));
  });
}

test('nhiều SKU -> nhiều trang, mọi trang giữ hướng', async () => {
  const lines = Array.from({ length: 80 }, (_, i) => ({ lineNumber: i + 1, productName: `Sản phẩm số ${i + 1}` }));
  const { pdf } = await build('BM02-QT01-BH', { ...SAMPLE_DATA, lines });
  const boxes = mediaBoxes(pdf);
  assert.ok(boxes.length >= 2);
  assert.ok(boxes.every(([w, h]) => w > h));
});

test('PASX: mỗi SKU một trang, có khách hàng và thông tin kỹ thuật', async () => {
  const plates = [1, 2, 3, 4, 5, 6, 7].map((no) => ({ no, color: no === 1 ? '14BK001B' : '', trame: '', anilox: '' }));
  const line = (n) => ({
    lineNumber: n, productName: `SKU ${n}`, pageBreak: n > 1 ? 'before' : '', productText: `SKU ${n} (510x420x285)`, spec: '510x420x285 mm',
    flute: 'BE', design: 'Thùng RSC', burst: '7', compression: '200', weight: '1032', kcg: 'KT150-3M125-KT150',
    proposals: '1/ A\n2/ B\n3/ C\n4/ D\n5/ E', dieCut: '', glue: 'X', staple: '', lamination: 'Không',
    bundling: 'Có', pallet: 'Tùy', other: 'a\nb', plates,
  });
  const { def, pdf } = await build('BM03-QT02-LTM', { quotationCode: 'QUO-1', customerName: 'NAM DƯƠNG', printedAt: '10/12/2026 00:10', lines: [line(1), line(2)] });
  const json = JSON.stringify(def);
  assert.ok(json.includes('NAM DƯƠNG') && json.includes('KT150-3M125-KT150') && json.includes('14BK001B'));
  assert.equal(mediaBoxes(pdf).length, 2, 'hai SKU = hai trang, mỗi trang có chữ ký');
});

test('ký hiệu ≥ ≤ dùng font NotoSansMath (Noto Sans không có glyph), chữ thường giữ nguyên', async () => {
  const { applyMathFont } = require('../src/render');
  assert.deepEqual(applyMathFont({ text: 'Bục: ≥ 710 kPa' }).text, ['Bục: ', { text: '≥', font: 'NotoSansMath' }, ' 710 kPa']);
  assert.equal(applyMathFont({ text: 'Không ký hiệu' }).text, 'Không ký hiệu');
  assert.deepEqual(applyMathFont({ text: ['a ≤ b', { text: 'c', bold: true }] }).text, ['a ', { text: '≤', font: 'NotoSansMath' }, ' b', { text: 'c', bold: true }]);
  const { pdf } = await build('BM03-QT02-LTM', { lines: [{ lineNumber: 1, productName: 'A', burst: '≥ 710 kPa', weight: '≤ 12.8 kg', plates: [] }] });
  assert.ok(pdf.toString('latin1').includes('NotoSansMath'), 'PDF nhúng font ký hiệu');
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

test("BM02: dưới tiêu đề có Số + khách hàng (cùng dòng), Gửi, Đề nghị", async () => {
  const { def, pdf } = await build("BM02-QT01-BH", { ...SAMPLE_DATA, quotationCode: "QUO-261209-247-032", customerName: "KHÔI NGUYÊN" });
  const flat = JSON.stringify(def.content);
  assert.ok(flat.includes("Số: QUO-261209-247-032, khách hàng: "), "Số và khách hàng cùng một dòng");
  assert.ok(flat.includes("Gửi: "));
  assert.ok(flat.includes("Phòng Kế hoạch"));
  assert.ok(flat.includes("Đề nghị phòng Kế hoạch làm báo giá cho mặt hàng sau:"));
  assert.ok(!flat.includes("Tên khách hàng"), "không còn dòng riêng Tên khách hàng");
  assert.ok(flat.includes("KHÔI NGUYÊN"));
  assert.ok(!flat.includes("{{"), "không còn placeholder chưa thay");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
});

test("BM02: footer có Ghi chú theo SKU và 3 bộ phận ký", async () => {
  const notes = [{ sku: 1, text: "Giao trước 20/12" }, { sku: 5, text: "Cần mẫu thử" }];
  const { def, pdf } = await build("BM02-QT01-BH", { ...SAMPLE_DATA, notes });
  const flat = JSON.stringify(def.content);
  assert.ok(flat.includes("*Ghi chú:"));
  assert.ok(flat.includes("- SKU #1: Giao trước 20/12"));
  assert.ok(flat.includes("- SKU #5: Cần mẫu thử"));
  for (const d of ["PHÒNG KẾ HOẠCH", "PHỤ TRÁCH BỘ PHẬN", "PHÒNG KINH DOANH"]) assert.ok(flat.includes(d), d);
  assert.ok(flat.includes("Tây Ninh, ngày ……tháng…..năm……"));
  assert.ok(!flat.includes("NGƯỜI BÀN GIAO"));
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  const none = await build("BM02-QT01-BH", { ...SAMPLE_DATA, notes: [] });
  assert.ok(JSON.stringify(none.def.content).includes("*Ghi chú:"), "vẫn có tiêu đề Ghi chú khi không SKU nào có ghi chú");
  assert.ok(!JSON.stringify(none.def.content).includes("- SKU #"));
});

test("BM02: hai bảng SKU (thông tin SP; đóng gói/vận chuyển/phủ mực), mỗi bảng vừa khổ trang, dữ liệu Sales điền đủ", async () => {
  const line = (n) => ({
    lineNumber: n, productName: "Thùng nắp đối khấu " + n, inner: "417×310×277", outer: "421×314×281", layers: "5", flute: "BE",
    burst: "9.5", compression: "180", weight: "650", colors: "4", kcg: "Kraft 150-Sóng 115-Test 135-Sóng 115-Test 135",
    quantity: "5.900 /đơn hàng", delivery: "Kho Bình Dương, KCN VSIP 1", perBundle: "25", transport: "40 (bó/pallet)\nChất pallet, có cột đai",
    shrink: [{ text: "Không", bold: false }], inkCoverage: "≤50%", note: "",
  });
  const { def, pdf } = await build("BM02-QT01-BH", { ...SAMPLE_DATA, lines: [line(1), line(2), line(3)] });
  const tables = def.content.filter((n) => n.table);
  assert.equal(tables.length, 2);
  for (const t of tables) {
    const n = t.table.widths.length;
    const w = t.table.widths.reduce((a, b) => a + b, 0) + n * 4 + (n + 1) * 0.5; // + lề ô 2+2 và nét kẻ 0.5 của compactGrid
    assert.ok(w <= 841.89 - 48, "bề rộng thực " + w + " ≤ vùng in A4 ngang (lề 24pt)");
    for (const row of t.table.body.slice(0, t.table.headerRows)) assert.equal(row.length, t.table.widths.length);
    assert.equal(t.table.body.length, t.table.headerRows + 3);
  }
  const [t1, t2] = tables.map((t) => JSON.stringify(t.table.body));
  for (const h of ["ĐỘ\\nBỤC", "ĐỘ\\nNÉN", "TRỌNG\\nLƯỢNG", "SỐ\\nMÀU\\nMỰC", "KẾT CẤU GIẤY", "ĐỊA ĐIỂM GIAO HÀNG"]) assert.ok(t1.includes(h), h);
  assert.ok(!t1.includes("kgf") && !t1.includes("(mm)") && !t1.includes("(gam)"), "đơn vị không còn trên header");
  for (const h of ["QUY CÁCH BAO GÓI", "QUY CÁCH VẬN CHUYỂN", "DIỆN\\nTÍCH\\nPHỦ\\nMỰC\\nIN/THÙNG", "TÊN SẢN PHẨM"]) assert.ok(t2.includes(h), h);
  assert.equal(tables[1].table.widths.length, 6, "bảng 2: một cột Diện tích phủ mực, không còn 4 cột ≤x%");
  assert.ok(t2.includes("≤50%") && !t2.includes("\"≤30%\"") && !t2.includes("\"≤100%\""), "ô hiện chữ mức phủ mực, không dấu X");
  assert.ok(!t2.includes("Số lượng thùng/bó"), "không còn sub-header Số lượng thùng/bó");
  assert.ok(t2.includes("CUỐN MÀNG CO") && t2.includes("Không"), "một cột Cuốn màng co, ô hiện Có/Không");
  for (const gone of ["Số lượng bó/pallet", "Chất pallet & cột đai", "Chất pallet & không cột đai", "Chất xá"]) assert.ok(!t2.includes(gone), "đã bỏ sub-header " + gone);
  assert.equal(tables[1].table.headerRows, 1);
  assert.ok(t2.includes("40 (bó/pallet)\\nChất pallet, có cột đai"));
  assert.ok(!(t1 + t2).includes("FGCODE") && !(t1 + t2).includes("SAPCODE"), "Sales không có FGCODE/SAPCODE nên không có cột");
  assert.ok(t1.includes("Kho Bình Dương, KCN VSIP 1") && t1.includes("5.900 /đơn hàng"));
  assert.ok(JSON.stringify(def.content).includes("Điền hoặc đánh dấu X"));
  assert.ok(mediaBoxes(pdf).length >= 1);
});

test("fitTableWidths: bảng compactGrid tràn thì co cho vừa vùng in, không tràn thì giữ nguyên", () => {
  const { fitTableWidths } = require("../src/render");
  const def = { pageSize: "A4", pageOrientation: "landscape", pageMargins: [24, 36, 24, 40] };
  const mk = (widths) => ({ layout: "compactGrid", table: { widths, body: [] } });
  const sum = (w) => w.reduce((a, b) => a + b, 0);
  const [big] = fitTableWidths([mk(Array(13).fill(60))], def); // 780 + 59 > 793.89
  assert.ok(sum(big.table.widths) + 13 * 4 + 14 * 0.5 <= 841.89 - 48 + 1e-6);
  assert.ok(sum(big.table.widths) > 730, "co đều, không co quá tay");
  const ok = mk(Array(13).fill(50));
  assert.equal(fitTableWidths([ok], def)[0], ok);
  const star = mk([50, "*"]);
  assert.equal(fitTableWidths([star], def)[0], star);
  const plain = { layout: "noBorders", table: { widths: Array(13).fill(100), body: [] } };
  assert.equal(fitTableWidths([plain], def)[0], plain);
});
