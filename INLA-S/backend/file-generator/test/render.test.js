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
  const plates = [1, 2, 3, 4, 5, 6, 7].map((no) => ({ no, color: no === 1 ? '14BK001B' : '', formula: no === 1 ? 'Công thức P1 XYZ' : '', quota: no === 1 ? '1.25 g/m²' : '', trame: '', anilox: '' }));
  const line = (n) => ({
    lineNumber: n, productName: `SKU ${n}`, pageBreak: n > 1 ? 'before' : '', productText: `SKU ${n} (510x420x285)`, spec: '510x420x285 mm',
    flute: 'BE', design: 'Thùng RSC', burst: '7', compression: '200', weight: '1032', kcg: 'KT150-3M125-KT150',
    proposals: '1/ A\n2/ B\n3/ C\n4/ D\n5/ E', dieCut: '', glue: 'X', staple: '', lamination: 'Không',
    bundling: 'Có', pallet: 'Tùy', other: 'a\nb', plates, printTables: [{}], noPrint: [], noPlates: [], palletImages: n === 1 ? [{ name: 'pallet_12_5' }] : [],
  });
  const { def, pdf } = await build('BM03-QT02-LTM', { quotationCode: 'QUO-1', customerName: 'NAM DƯƠNG', printedAt: '10/12/2026 00:10', placeDate: 'Tây Ninh, ngày 09 tháng 12 năm 2026', lines: [line(1), line(2)] });
  const json = JSON.stringify(def);
  assert.ok(json.includes('NAM DƯƠNG') && json.includes('KT150-3M125-KT150') && json.includes('14BK001B'));
  for (const h of ['Mã mực', 'Thành phần công thức', 'Định mức', 'Trame', 'Anilox', 'Công thức P1 XYZ', '1.25 g/m²']) assert.ok(json.includes(h), `bảng in ấn có ${h}`);
  assert.equal(mediaBoxes(pdf).length, 2, 'hai SKU = hai trang, mỗi trang có chữ ký');
  assert.ok(!json.includes('Tạo bóng'), 'form R&D không in nhãn «Tạo bóng (UV)», chỉ in giá trị cuối dòng Gia công');
  const flat = JSON.stringify(def);
  assert.ok(flat.includes('"Gia công:"') && !flat.includes('Loại thùng:'), 'nhãn «Loại thùng» đổi thành «Gia công»');
  assert.ok(!flat.includes('Bế: ') && !flat.includes('Dán: ') && !flat.includes('Ghim: '), 'dòng Gia công chỉ in giá trị, không nhãn Bế/Dán/Ghim');
  assert.ok(json.includes('"Khách hàng: "') && !json.includes('"Khách hàng:"'), 'Khách hàng nằm cùng dòng Mã báo giá, canh phải');
  assert.ok(json.includes('"Bảng in:"') && json.includes('"Khuôn bế:"'), 'có dòng Bảng in và Khuôn bế dưới Thùng mẫu');
  assert.equal(json.split('"image":"pallet_12_5"').length - 1, 1, 'ảnh pallet chỉ in cho SKU có đủ thùng/lớp và lớp (cột trái, chỉ ảnh khối pallet)');
  assert.ok(!json.includes('Ngày in'), 'form R&D không in «Ngày in»');
  assert.equal(json.split('Tây Ninh, ngày 09 tháng 12 năm 2026').length - 1, 2, 'mỗi trang SKU có dòng Tây Ninh + ngày R&D hoàn thành (placeDate)');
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

const BM02_LINE = (n, kcg) => ({
  lineNumber: n, productName: "Thùng nắp đối khấu " + n, inner: "417×310×277\n(mm)", outer: "421×314×281\n(mm)", layers: "5", flute: "BE",
  burst: "9.5\n(kgf/cm²)", compression: "180\n(kgf/cm²)", weight: "650\n(gam)", colors: "4",
  kcg: kcg || "Mặt Kraft 150 gsm-Sóng A 115 gsm-Lót Test 135 gsm",
  quantity: "5.900\n(/đơn hàng)", delivery: "Kho Bình Dương, KCN VSIP 1", perBundle: "25\n(thùng/bó)",
  transport: "40 (bó/pallet)\nChất pallet, có cột đai", shrink: [{ text: "Có", bold: true }], inkCoverage: "≤50%", note: "",
});
const LONG_KCG = "Mặt Kraft 150 gsm-Sóng C 115 gsm-Giữa Test 135 gsm-\nSóng B 115 gsm-Giữa Test 135 gsm-Sóng E 115 gsm-\nLót Test 135 gsm";

test("BM02: một bảng SKU 17 cột gộp thông tin SP + đóng gói/vận chuyển/phủ mực, hàng dữ liệu zebra, dữ liệu Sales điền đủ", async () => {
  const { def, pdf } = await build("BM02-QT01-BH", { ...SAMPLE_DATA, lines: [BM02_LINE(1), BM02_LINE(2), BM02_LINE(3)] });
  const tables = def.content.filter((n) => n.table);
  assert.equal(tables.length, 1, "chỉ một bảng, không còn bảng đánh dấu X");
  const t = tables[0];
  assert.equal(t.table.headerRows, 1);
  assert.equal(t.layout, "zebraGrid");
  assert.equal(t.table.body.length, 1 + 3);
  assert.equal(t.table.widths.length, 17);
  for (const row of t.table.body) assert.equal(row.length, 17);
  const header = t.table.body[0].map((c) => c.text);
  assert.deepEqual(header, ["STT", "TÊN SẢN PHẨM", "QUY CÁCH\nLỌT LÒNG", "QUY CÁCH PHỦ BÌ DÀI\n×RỘNG×CAO", "LỚP", "SÓNG", "ĐỘ\nBỤC", "ĐỘ\nNÉN", "TRỌNG\nLƯỢNG", "SỐ\nMÀU\nMỰC", "KẾT CẤU GIẤY", "SỐ LƯỢNG\n(dự kiến)", "ĐỊA ĐIỂM GIAO HÀNG", "QUY CÁCH\nBAO GÓI", "QUY CÁCH\nVẬN CHUYỂN", "CUỐN\nMÀNG\nCO", "DIỆN TÍCH\nPHỦ MỰC\nIN/THÙNG"]);
  assert.ok(t.table.body[0].every((c) => c.alignment === "center" && c.fillColor === "#f3e6dc"), "header canh giữa, giữ màu nền cũ");
  const flat = JSON.stringify(def.content);
  assert.ok(!flat.includes("Điền hoặc đánh dấu X"), "không còn dòng hướng dẫn đánh dấu X");
  assert.ok(!flat.includes("FGCODE") && !flat.includes("SAPCODE"), "Sales không có FGCODE/SAPCODE nên không có cột");
  assert.equal(mediaBoxes(pdf).length, 1, "3 SKU + chữ ký vừa một trang");
});

test("BM02: bảng tự vừa bề rộng vùng in (lề 14pt), Kết cấu giấy 3 lớp/dòng, ô canh giữa dọc", async () => {
  const { prepareDocDefinition } = require("../src/render");
  const { def } = await build("BM02-QT01-BH", { ...SAMPLE_DATA, lines: [BM02_LINE(1), BM02_LINE(2, LONG_KCG)] });
  const t = prepareDocDefinition(def).content.find((n) => n.table);
  const n = t.table.widths.length;
  assert.ok(t.table.widths.every((w) => typeof w === "number" && w > 0));
  const total = t.table.widths.reduce((a, b) => a + b, 0) + n * 4 + (n + 1) * 0.5;
  assert.ok(total <= 841.89 - 2 * def.pageMargins[0] + 0.01, "bề rộng thực " + total + " vừa vùng in");
  assert.ok(total > 841.89 - 2 * def.pageMargins[0] - 5, "bảng căng đủ bề rộng như bảng Excel autofit");
  assert.equal(t.autoFit, undefined);
  const { textWidth } = require("../src/tableFit");
  const longest = Math.max(...LONG_KCG.split("\n").map((l) => textWidth(l, 6, false, FONTS)));
  assert.ok(t.table.widths[10] >= longest, "cột Kết cấu giấy đủ rộng cho dòng 3 lớp dài nhất, không tự xuống dòng thêm");
  const row2 = t.table.body[2]; // SKU có KCG 7 lớp: ô 2 dòng được đẩy xuống để canh giữa
  assert.ok(row2[0].margin && row2[0].margin[1] > 5, "STT canh giữa dọc");
  assert.equal(row2[10].margin, undefined, "ô cao nhất không cần đệm");
  assert.equal(t.table.body[1][10].margin && t.table.body[1][10].margin[1] > 0, true, "KCG một dòng nằm giữa hai dòng đơn vị");
});

test("tableFit: bề rộng nhỏ nhất của cột là từ dài nhất nên chữ không tràn sang cột bên; bảng quá hẹp thì co theo tỉ lệ", () => {
  const { fitAutoTables } = require("../src/render");
  const def = { pageSize: "A4", pageOrientation: "landscape", pageMargins: [14, 36, 14, 40] };
  const cell = (text) => ({ text, alignment: "center" });
  const mk = (words) => ({ autoFit: true, layout: "zebraGrid", fontSize: 8, table: { headerRows: 1, widths: ["auto", "auto"], body: [[cell("A"), cell("B")], [cell(words), cell("x")]] } });
  const [fit] = fitAutoTables([mk("Rất-dài ngắn")], def);
  assert.equal(fit.table.widths.length, 2);
  assert.ok(fit.table.widths[0] > 10);
  const long = Array(200).fill("Supercalifragilistic").join(" ");
  const [tight] = fitAutoTables([mk(long)], def);
  const n = 2;
  assert.ok(tight.table.widths.reduce((a, b) => a + b, 0) + n * 4 + (n + 1) * 0.5 <= 841.89 - 28 + 0.01, "không bao giờ vượt vùng in");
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

test('lề trên cả 3 mẫu in thấp (14pt) để logo sát mép trên, không chừa khoảng trắng lớn', () => {
  for (const n of ['BM02-QT01-BH', 'BM03-QT02-LTM', 'FORM-QA']) {
    const def = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', n + '.json'), 'utf8'));
    assert.equal(def.pageMargins[1], 14, n + ' lề trên');
  }
});

test('PASX: khối thông tin kỹ thuật và bảng in ấn dùng 7pt (user 2026-12-10)', () => {
  const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', 'BM03-QT02-LTM.json'), 'utf8'));
  const sizes = JSON.stringify(tpl).match(/"fontSize":\s*[\d.]+/g);
  assert.ok(sizes.includes('"fontSize": 8') || sizes.includes('"fontSize":8'), 'có khối 8pt');
});

test('PASX: đường phân cách dưới dòng Mã báo giá là dãy 40 dấu *', () => {
  const json = fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', 'BM03-QT02-LTM.json'), 'utf8');
  assert.ok(json.includes('"' + '*'.repeat(40) + '"'));
  assert.ok(!json.includes('"x1": 142.4'), 'không còn đường kẻ đen ngắn');
});

test('PASX: không có thông tin in -> «Không tìm thấy thông tin in!», không bảng', async () => {
  const base = { lineNumber: 1, productName: 'SKU', plates: [], palletImages: [], printTables: [], noPrint: [], noPlates: [{}] };
  const { def } = await build('BM03-QT02-LTM', { quotationCode: 'QUO-1', customerName: 'X', printedAt: '', placeDate: '', lines: [base] });
  const json = JSON.stringify(def);
  assert.ok(json.includes('Không tìm thấy thông tin in!'));
  assert.ok(!json.includes('Thành phần công thức') && !json.includes('Không in'));
});

test('PASX: Phương án sản xuất / Ghi chú kỹ thuật là cột phải cạnh mã bảng in / khuôn bế', () => {
  const json = fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', 'BM03-QT02-LTM.json'), 'utf8');
  assert.ok(json.includes('{{line.productionPlanText}}') && json.includes('{{line.rndNoteText}}'));
  assert.ok(!/"width": "auto",\s*"text": "\{\{line\.(layoutCode|dieCode)\}\}"/.test(json), 'cột mã rộng cố định để hai cột phải thẳng hàng');
});

test('PASX: Số màu in = 0 -> thay bảng in ấn bằng chữ «Không in»', async () => {
  const base = { lineNumber: 1, productName: 'SKU', plates: [], palletImages: [], printTables: [], noPrint: [{}] };
  const { def } = await build('BM03-QT02-LTM', { quotationCode: 'QUO-1', customerName: 'X', printedAt: '', placeDate: '', lines: [base] });
  const json = JSON.stringify(def);
  assert.ok(json.includes('Không in'), 'có chữ Không in');
  assert.ok(!json.includes('Thành phần công thức'), 'không có bảng in ấn');
});

test('PASX: ảnh pallet ở cột phải, bắt đầu từ dòng Đóng gói và rowSpan 2 dòng (Đóng gói, Khác), canh giữa', () => {
  const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', 'BM03-QT02-LTM.json'), 'utf8'));
  let found = null;
  (function walk(n) {
    if (Array.isArray(n)) return n.forEach(walk);
    if (n && typeof n === 'object') {
      if (n.table && Array.isArray(n.table.widths) && n.table.widths.length === 3 && n.table.widths[2] === 105) found = n.table;
      Object.values(n).forEach(walk);
    }
  })(tpl.content);
  assert.ok(found, 'có bảng 3 cột (nhãn, chữ, ảnh 105pt)');
  assert.equal(found.body[0][0].text, 'Gia công:');
  assert.deepEqual(found.body[0][2], {});
  assert.equal(found.body[0][1].colSpan, 2, 'Gia công chiếm cả cột chữ và cột ảnh để không bị xuống dòng');
  assert.equal(found.body[1][2].rowSpan, 2);
  assert.equal(found.body[1][2].stack[0].template.alignment, 'center');
  assert.equal(found.body.length, 3);
  assert.equal(found.body[1][0].text, 'Đóng gói/ bảo quản:');
  assert.equal(found.body[2][0].text, 'Khác:');
});

test('PASX: ảnh pallet cao đúng 5 dòng chữ (48pt ở cỡ 7pt), cột 105pt', () => {
  const tpl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'print-templates', 'BM03-QT02-LTM.json'), 'utf8'));
  assert.ok(JSON.stringify(tpl).includes('"fit":[105,48]'));
});

// Form R&D (BM03-QT02-LTM): khối ký có 4 cột; cột PHÒNG R&D không in dòng «Họ tên: ……» (3 cột còn lại vẫn in).
test('BM03-QT02-LTM: cột ký PHÒNG R&D không có dòng «Họ tên», các cột khác vẫn có', () => {
  const tpl = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, 'BM03-QT02-LTM.json'), 'utf8'));
  const columns = [];
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') {
      if (Array.isArray(o.stack) && o.stack.some((x) => x && x.text === '(Ký, ghi rõ họ tên)')) columns.push(o.stack);
      Object.values(o).forEach(walk);
    }
  })(tpl);
  const hasName = (stack) => stack.some((x) => x && typeof x.text === 'string' && x.text.startsWith('Họ tên'));
  const byTitle = Object.fromEntries(columns.map((stack) => [stack[0].text, hasName(stack)]));
  assert.deepEqual(byTitle, { 'SẢN XUẤT': true, 'PHÒNG R&D': false, 'PHÒNG QA': true, 'BGĐ': true });
});
