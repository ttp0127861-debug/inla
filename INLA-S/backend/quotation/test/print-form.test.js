const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

const CODE = "QUO-261204-123-01";
const OWNER = "sales1@inla.vn";

let quotationRow;
Object.assign(db, {
  isDatabaseConfigured: () => true,
  query: async (text, params) => {
    if (/s\.sales_line_note/.test(text)) {
      return {
        rows: [
          { line_number: 1, item_name: "Thùng A", sales_line_note: "  Giao trước 20/12  " },
          { line_number: 2, item_name: null, sales_line_note: "   " },
          { line_number: 3, item_name: "Thùng C", sales_line_note: null },
          { line_number: 5, item_name: "Thùng E", sales_line_note: "Cần mẫu thử" },
        ],
      };
    }
    if (/FROM quotation_line_items li/.test(text)) {
      return {
        rows: [
          { line_number: 1, item_name: "Thùng A", quantity: 1700, quantity_unit: "/đơn hàng", layer_count: 3, flute_type: "B", outer_length_mm: "510.00", outer_width_mm: "420.00", outer_height_mm: "285.00", box_category: "Thùng RSC", run_burst_standard: "7", run_compression_standard: "200", run_paper_structures: [{ paperTypes: ["KT", "3M", "KT"], basisWeights: ["150", "125", "150"] }, { paperTypes: [], basisWeights: [] }, { paperTypes: ["KB", "3M", "KB"], basisWeights: ["140", "115", "140"] }], finish_glue: "X" },
          { line_number: 2, item_name: null },
        ],
      };
    }
    if (/FROM quotation_tasks/.test(text)) {
      return { rows: [{ completed_at: new Date("2026-12-08T17:30:00Z") }] };
    }
    if (/FROM quotation_line_items_rnd_print_plates/.test(text)) {
      return { rows: [{ line_number: 1, plate_no: 1, color_system: "14BK001B", trame: "50", anilox: null }] };
    }
    if (/FROM quotation_line_items WHERE quotation_code/.test(text)) {
      return { rows: [{ line_number: 1, item_name: "Thùng A" }, { line_number: 2, item_name: null }] };
    }
    if (/FROM quotations WHERE quotation_code = \$1/.test(text) || /WHERE q\.quotation_code = \$1/.test(text)) {
      return { rows: quotationRow && params[0] === quotationRow.quotation_code ? [quotationRow] : [] };
    }
    throw new Error(`unexpected query: ${text}`);
  },
});

const { requestPrintForm, parsePrintBody, canPrint, PRINT_FORMS, printedAtText, buildSalesLine, placeDateText } = require("../src/services/printForm");
const { handler } = require("../src/index");

const saved = { ...process.env };
test.beforeEach(() => {
  process.env.S3_LAMBDA_NAME = "s3-fn";
  process.env.FILE_GENERATOR_LAMBDA_NAME = "gen-fn";
  quotationRow = { quotation_code: CODE, workflow_status: "approved", sales_owner_username: OWNER, customer_name: "KHÔI NGUYÊN" };
});
test.afterEach(() => {
  process.env = { ...saved };
});

const NOW = new Date("2026-12-09T03:15:00Z");

const KEY = (hash = "a".repeat(64)) => `quotations/${CODE}/print/${hash}.pdf`;

/** Fake Lambda client: file-generator (gen-fn) và s3 (s3-fn) đều được gọi ĐỒNG BỘ. */
function fakeClient({ genAnswer, genFunctionError, genThrows, s3Answer, s3FunctionError, s3Throws } = {}) {
  const calls = [];
  const reply = (answer, functionError) => ({ FunctionError: functionError, Payload: Buffer.from(JSON.stringify(answer)) });
  return {
    calls,
    async send(command) {
      const input = command.input;
      calls.push(input);
      if (input.FunctionName === "gen-fn") {
        if (genThrows) throw new Error("gen down");
        return reply(genAnswer ?? { ok: true, objectKey: KEY(), existed: false }, genFunctionError);
      }
      if (s3Throws) throw new Error("boom");
      return reply(s3Answer ?? { ok: true, getUrl: "https://s3/get?sig", expiresInSeconds: 900 }, s3FunctionError);
    },
  };
}

test("ma trận trạng thái × form (đúng bảng user chốt)", () => {
  const statuses = ["draft", "qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed", "cancelled"];
  const expectSales = new Set(["qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"]);
  const expectTech = new Set(["executor_consolidation", "approved", "rejected", "closed"]);
  for (const s of statuses) {
    assert.equal(canPrint("sales", s), expectSales.has(s), `sales/${s}`);
    assert.equal(canPrint("qa", s), expectTech.has(s), `qa/${s}`);
    assert.equal(canPrint("rnd", s), expectTech.has(s), `rnd/${s}`);
  }
});

test("parsePrintBody: chỉ nhận sales | qa | rnd", () => {
  assert.deepEqual(parsePrintBody({ form: "qa" }), { form: "qa" });
  for (const bad of [{}, { form: "" }, { form: "QA" }, { form: "executor" }, { form: 1 }, { form: "__proto__" }, { form: "toString" }, null]) {
    assert.throws(() => parsePrintBody(bad), { name: "ValidationError" }, JSON.stringify(bad));
  }
});

test("template theo form: BM02-QT01-BH / FORM-QA / BM03-QT02-LTM", () => {
  assert.equal(PRINT_FORMS.sales.templateName, "BM02-QT01-BH");
  assert.equal(PRINT_FORMS.qa.templateName, "FORM-QA");
  assert.equal(PRINT_FORMS.rnd.templateName, "BM03-QT02-LTM");
});

test("giờ in theo UTC+7, dd/MM/yyyy HH:mm", () => {
  assert.equal(printedAtText(NOW), "09/12/2026 10:15");
  // Ngày ký form R&D = ngày R&D hoàn thành theo giờ VN (UTC+7); chưa hoàn thành → để trống như form giấy.
  assert.equal(placeDateText("2026-12-09T18:30:00Z"), "Tây Ninh, ngày 10 tháng 12 năm 2026");
  assert.equal(placeDateText(new Date("2026-03-05T03:00:00Z")), "Tây Ninh, ngày 05 tháng 03 năm 2026");
  assert.equal(placeDateText(null), "Tây Ninh, ngày ……tháng…..năm……");
});

test("thành công: file-generator đồng bộ trước, rồi s3 ký GET cho đúng objectKey, trả URL", async () => {
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "rnd", { client, now: NOW, requestId: "abcdef12-0000" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { url: "https://s3/get?sig", fileName: `PASX-${CODE}.pdf` });

  const [genCall, s3Call] = client.calls;
  assert.equal(genCall.FunctionName, "gen-fn");
  assert.equal(genCall.InvocationType, "RequestResponse");
  const gen = JSON.parse(genCall.Payload.toString());
  assert.equal(gen.templateName, "BM03-QT02-LTM");
  assert.equal(gen.quotationCode, CODE);
  assert.equal(gen.requestId, "abcdef12-0000");
  assert.deepEqual(gen.data, {
    quotationCode: CODE,
    customerName: "KHÔI NGUYÊN",
    printedAt: "09/12/2026 10:15",
    lines: gen.data.lines,
    notes: [],
    placeDate: "Tây Ninh, ngày 09 tháng 12 năm 2026",
  });
  assert.equal(gen.data.lines.length, 2);
  const [l1, l2] = gen.data.lines;
  assert.equal(l1.productText, "Thùng A (510x420x285) (sản lượng đơn hàng 1700 thùng)");
  assert.equal(l1.spec, "510x420x285 (phủ bì)");
  assert.equal(l1.design, "Thùng RSC");
  assert.equal(l1.burst, "7");
  assert.equal(l1.proposals, "1/ KT150-3M125-KT150\n2/ KB140-3M115-KB140", "chỉ kết cấu có dữ liệu, đánh số lại, không dòng trống");
  assert.equal(l2.proposals, "");
  assert.equal(l1.glue, "X");
  assert.equal(l1.pageBreak, "");
  assert.equal(l2.pageBreak, "before", "mỗi SKU từ thứ hai bắt đầu trang mới");
  assert.equal(l2.productText, "", "null → chuỗi rỗng");
  assert.equal(l1.plates.length, 1, "chỉ in dòng có thông tin");
  assert.deepEqual(l1.plates[0], { no: 1, color: "14BK001B", formula: "", quota: "", trame: "50", anilox: "" });
  assert.equal("putUrl" in gen, false, "không còn URL PUT: file-generator tự ghi S3");

  assert.equal(s3Call.FunctionName, "s3-fn");
  assert.equal(s3Call.InvocationType, "RequestResponse");
  const s3Payload = JSON.parse(s3Call.Payload.toString());
  assert.equal(s3Payload.source, "inla.quotation");
  assert.equal(s3Payload.action, "presignGeneratedDownload");
  assert.equal(s3Payload.objectKey, KEY(), "key do file-generator trả về (hash), không do quotation đặt");
  assert.equal(s3Payload.downloadFileName, `PASX-${CODE}.pdf`);
});

test("file đã có (existed=true) vẫn trả URL như bình thường", async () => {
  const client = fakeClient({ genAnswer: { ok: true, objectKey: KEY("b".repeat(64)), existed: true } });
  const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW });
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(client.calls[1].Payload.toString()).objectKey, KEY("b".repeat(64)));
});

test("sai trạng thái → 409, không gọi Lambda nào", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "qa", { client, now: NOW });
  assert.equal(res.statusCode, 409);
  assert.equal(client.calls.length, 0);
});

test("thiếu env tên Lambda → 500, không gọi Lambda nào", async () => {
  delete process.env.FILE_GENERATOR_LAMBDA_NAME;
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW });
  assert.equal(res.statusCode, 500);
  assert.equal(client.calls.length, 0);
});

test("file-generator lỗi (FunctionError / ok:false / ném / key lạ) → 500 và không xin URL tải về", async () => {
  const cases = [
    { genFunctionError: "Unhandled" },
    { genAnswer: { ok: false, error: "TEMPLATE_NOT_FOUND" } },
    { genAnswer: { ok: true } },
    { genAnswer: { ok: true, objectKey: "quotations/QUO-261204-123-99/print/x.pdf" }, label: "key của báo giá khác" },
    { genAnswer: { ok: true, objectKey: `quotations/${CODE}/1/sales/x.pdf` }, label: "key ngoài thư mục print" },
    { genThrows: true },
  ];
  for (const opts of cases) {
    const client = fakeClient(opts);
    const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW });
    assert.equal(res.statusCode, 500, JSON.stringify(opts));
    assert.equal(client.calls.filter((c) => c.FunctionName === "s3-fn").length, 0, JSON.stringify(opts));
    assert.doesNotMatch(res.body, /TEMPLATE_NOT_FOUND|gen down/, "không lộ chi tiết nội bộ");
  }
});

test("s3 lỗi khi ký URL (FunctionError / ok:false / ném) → 500", async () => {
  for (const opts of [{ s3FunctionError: "Unhandled" }, { s3Answer: { ok: false, error: "VALIDATION_ERROR" } }, { s3Throws: true }]) {
    const res = await requestPrintForm(quotationRow, "sales", { client: fakeClient(opts), now: NOW });
    assert.equal(res.statusCode, 500, JSON.stringify(opts));
  }
});

test("route: body sai → 400; SALES không phải chủ → 404 (không lộ tồn tại)", async () => {
  const ev = (role, body, email) => ({
    routeKey: "POST /quotations/{code}/print",
    pathParameters: { code: CODE },
    body: JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { "cognito:groups": role, email: email || `${role.toLowerCase()}@inla.vn` } } } },
  });
  assert.equal((await handler(ev("QA", { form: "nope" }))).statusCode, 400);
  assert.equal((await handler(ev("SALES", { form: "sales" }, "other@inla.vn"))).statusCode, 404);
  quotationRow.workflow_status = "draft";
  assert.equal((await handler(ev("QA", { form: "qa" }))).statusCode, 404);
});

test("form Sales: ghi chú gộp theo SKU, bỏ SKU trống, trim", async () => {
  const client = fakeClient();
  const res = await requestPrintForm(quotationRow, "sales", { client, now: NOW, requestId: "abcdef12-0001" });
  assert.equal(res.statusCode, 200);
  const gen = JSON.parse(client.calls[0].Payload.toString());
  assert.equal(gen.templateName, "BM02-QT01-BH");
  assert.deepEqual(gen.data.notes, [
    { sku: 1, text: "Giao trước 20/12" },
    { sku: 5, text: "Cần mẫu thử" },
  ]);
});

test("buildSalesLine: chỉ dữ liệu Sales, ô đánh dấu theo cờ", () => {
  const base = { line_number: 2, item_name: "Thùng B", quantity: 5900, quantity_unit: "/đơn hàng", layer_count: 5, flute_type: "BE",
    inner_length_mm: "417.00", inner_width_mm: "310.00", inner_height_mm: "277.00", outer_length_mm: "421.00", outer_width_mm: "314.00", outer_height_mm: null,
    paper_structure_1: "KT150", paper_structure_2: "3M115", paper_structure_3: "KT135", paper_structure_4: "3M115", paper_structure_5: "KT135", paper_structure_6: "X", paper_structure_7: "Y",
    burst_with_driver_note: "9.5", compression_strength_note: "180", product_weight_g: 650, print_color_count: 4, ink_coverage_band: "le_50",
    units_per_bundle: 25, bundles_per_pallet: 40, pallet_stack_strapped: true, pallet_column_strap: true, shrink_wrap: false,
    delivery_location: " Kho A ", sales_line_note: "  ghi chú  " };
  const l = buildSalesLine(base);
  assert.equal(l.inner, "417×310×277\n(mm)", "đơn vị nằm dòng dưới giá trị, trong cùng ô");
  assert.equal(l.outer, "421×314\n(mm)", "cạnh trống bị bỏ");
  assert.deepEqual([l.burst, l.compression, l.weight], ["9.5\n(kgf/cm²)", "180\n(kgf/cm²)", "650\n(gam)"]);
  assert.equal(l.kcg, "KT150-3M115-KT135-\n3M115-KT135", "chỉ layer_count lớp đầu; mỗi dòng 3 lớp, dòng chưa hết kết thúc bằng «-»");
  assert.equal(buildSalesLine({ ...base, layer_count: 3 }).kcg, "KT150-3M115-KT135", "3 lớp một dòng");
  assert.equal(buildSalesLine({ ...base, layer_count: 7, paper_structure_6: "A6", paper_structure_7: "B7" }).kcg, "KT150-3M115-KT135-\n3M115-KT135-A6-\nB7", "7 lớp = 3 dòng 3-3-1");
  assert.equal(l.quantity, "5.900\n(/đơn hàng)", "đơn vị số lượng xuống dòng dưới, trong ngoặc");
  assert.equal(buildSalesLine({ ...base, quantity_unit: "" }).quantity, "5.900", "không có đơn vị thì chỉ số lượng");
  assert.equal(l.transport, "40 (bó/pallet)\nChất pallet, có cột đai");
  assert.deepEqual(l.shrink, [{ text: "Không", bold: false }], "Cuốn màng co một cột: không cuốn → «Không» thường");
  assert.equal(l.inkCoverage, "≤50%");
  for (const [band, txt] of [["le_30", "≤30%"], ["le_70", "≤70%"], ["le_100", "≤100%"], [null, ""], ["khac", ""]]) assert.equal(buildSalesLine({ ...base, ink_coverage_band: band }).inkCoverage, txt);
  assert.equal(l.perBundle, "25\n(thùng/bó)", "đơn vị «thùng/bó» xuống dòng dưới, trong ngoặc");
  assert.equal(buildSalesLine({ ...base, units_per_bundle: null }).perBundle, "");
  assert.equal(l.delivery, "Kho A");
  assert.equal(l.note, "ghi chú");
  const loose = buildSalesLine({ ...base, pallet_stack_strapped: false, pallet_column_strap: false, shrink_wrap: true });
  assert.equal(loose.transport, "Chất xá", "chất xá thì không có số bó/pallet");
  assert.equal(buildSalesLine({ ...base, pallet_column_strap: false }).transport, "40 (bó/pallet)\nChất pallet, không cột đai");
  assert.equal(buildSalesLine({ ...base, bundles_per_pallet: null }).transport, "Chất pallet, có cột đai");
  assert.deepEqual(loose.shrink, [{ text: "Có", bold: true }], "cuốn màng co → «Có» in đậm");
  const noRow = buildSalesLine({ line_number: 3, item_name: "C", pallet_stack_strapped: null });
  assert.deepEqual([noRow.transport, noRow.shrink, noRow.quantity], ["", "", ""]);
  assert.deepEqual([noRow.inner, noRow.outer, noRow.burst, noRow.compression, noRow.weight], ["", "", "", "", ""], "không có giá trị thì không in đơn vị");
});

test("palletText: xếp pallet R&D «giá trị (đơn vị)», bỏ mục chưa nhập, 0 vẫn in", () => {
  const { palletText } = require("../src/services/printForm");
  assert.equal(palletText({ pallet_cartons_per_layer: 12, pallet_layers: 5, pallet_wrap_rounds: 2 }), "12 (thùng/lớp), 5 (lớp), 2 (vòng màng phim)");
  assert.equal(palletText({ pallet_cartons_per_layer: 10, pallet_layers: null, pallet_wrap_rounds: 0 }), "10 (thùng/lớp), 0 (vòng màng phim)");
  assert.equal(palletText({}), "");
  // Luật Sales: Chất pallet có/không cột đai, hoặc Chất xá (dữ liệu Sales của SKU)
  const n = { pallet_cartons_per_layer: 12, pallet_layers: 5, pallet_wrap_rounds: 2 };
  assert.equal(palletText({ ...n, pallet_stack_strapped: true, pallet_column_strap: true }), "Chất pallet, có cột đai, 12 (thùng/lớp), 5 (lớp), 2 (vòng màng phim)");
  assert.equal(palletText({ ...n, pallet_stack_strapped: true, pallet_column_strap: false }), "Chất pallet, không cột đai, 12 (thùng/lớp), 5 (lớp), 2 (vòng màng phim)");
  assert.equal(palletText({ ...n, pallet_stack_strapped: false, pallet_column_strap: true }), "Chất xá, 12 (thùng/lớp), 5 (lớp), 2 (vòng màng phim)");
  assert.equal(palletText({ pallet_stack_strapped: false }), "Chất xá");
});

test("buildRndLine: bảng in ấn đủ Mã mực, Thành phần công thức, Định mức, Trame, Anilox cho P1–P7", () => {
  const { buildRndLine } = require("../src/services/printForm");
  const line = buildRndLine({ line_number: 1 }, [{ line_number: 1, plate_no: 2, color_system: "PMS 182C", formula_composition: "cyan/magenta", quota: "1.3 g/m²", trame: "60", anilox: "1000" }], 0);
  assert.equal(line.plates.length, 1, "chỉ in dòng có thông tin");
  assert.deepEqual(line.plates[0], { no: 2, color: "PMS 182C", formula: "cyan/magenta", quota: "1.3 g/m²", trame: "60", anilox: "1000" });
  assert.equal(buildRndLine({ line_number: 1, pallet_notes: "Pallet gỗ 1.2x1m" }, [], 0).transport, "Pallet gỗ 1.2x1m");
});

test("buildRndLine: Số lớp/sóng = «<số lớp> lớp — sóng <sóng>» theo SKU, không lấy sóng R&D", () => {
  const { buildRndLine, layerFluteText } = require("../src/services/printForm");
  assert.equal(buildRndLine({ line_number: 1, layer_count: 3, flute_type: "A", flute_kind: "BC" }, [], 0).flute, "3 lớp — sóng A");
  assert.equal(layerFluteText(5, "BE"), "5 lớp — sóng BE");
  assert.equal(layerFluteText(null, "BE"), "sóng BE");
  assert.equal(layerFluteText(7, null), "7 lớp");
  assert.equal(layerFluteText(null, null), "");
  assert.equal(buildRndLine({ line_number: 1, print_other_notes: "In 4 màu", flute_other: "Sóng BC", rnd_note: "R&D line 1 seed" }, [], 0).other, "In 4 màu\nSóng BC", "không in Ghi chú kỹ thuật (rnd_note)");
  assert.deepEqual(buildRndLine({ line_number: 1, pallet_cartons_per_layer: 12, pallet_layers: 5 }, [], 0).palletImages, [{ name: "pallet_12_5" }]);
  for (const bad of [{}, { pallet_cartons_per_layer: 9, pallet_layers: 5 }, { pallet_cartons_per_layer: 12, pallet_layers: 8 }, { pallet_cartons_per_layer: 12 }]) {
    assert.deepEqual(buildRndLine({ line_number: 1, ...bad }, [], 0).palletImages, [], JSON.stringify(bad));
  }
  const np = (v) => buildRndLine({ line_number: 1, print_color_count: v }, [], 0);
  assert.deepEqual([np(0).noPrint.length, np(0).printTables.length], [1, 0], "0 màu → Không in");
  assert.deepEqual([np("0").noPrint.length, np("0").printTables.length], [1, 0]);
  for (const v of [3, null, undefined, ""]) assert.deepEqual([np(v).noPrint.length, np(v).noPlates.length], [0, 1], String(v));
  const pl = [{ plate_no: 1, color_system: "PMS 1" }, { plate_no: 3, trame: "55" }, { plate_no: 4, color_system: "  " }];
  const withPlates = buildRndLine({ line_number: 1, print_color_count: 2 }, pl, 0);
  assert.deepEqual(withPlates.plates.map((p) => p.no), [1, 3], "chỉ in dòng có thông tin, giữ số P gốc");
  assert.deepEqual([withPlates.printTables.length, withPlates.noPlates.length, withPlates.noPrint.length], [1, 0, 0]);
  const none = buildRndLine({ line_number: 1, print_color_count: 2 }, [], 0);
  assert.deepEqual([none.printTables.length, none.noPlates.length, none.noPrint.length], [0, 1, 0], "không có thông tin in");
  assert.deepEqual([np(0).noPlates.length], [0], "0 màu → Không in, không báo không tìm thấy");
  const codes = buildRndLine({ line_number: 1, layout_code: " BI-001 ", die_code: "KB-009" }, [], 0);
  assert.equal(codes.layoutCode, "BI-001");
  assert.equal(codes.dieCode, "KB-009");
  assert.equal(buildRndLine({ line_number: 1 }, [], 0).dieCode, "");
  const q = buildRndLine({ line_number: 1, layout_code: "LYT-BG-001", layout_quote_code: "BGIN-7781", die_code: "KB-2026-001", die_quote_code: " BGKB-4420 " }, [], 0);
  assert.equal(q.layoutCode, "LYT-BG-001\nMã báo giá bảng in: BGIN-7781");
  assert.equal(q.dieCode, "KB-2026-001\nMã báo giá khuôn bế: BGKB-4420");
  const x = buildRndLine({ line_number: 1, layout_code: "L", die_code: "D", production_plan: "in > sóng", rnd_note: "ghi chú" }, [], 0);
  assert.equal(x.productionPlanText, "Phương án sản xuất: in > sóng");
  assert.equal(x.rndNoteText, "Ghi chú kỹ thuật: ghi chú");
  assert.equal(buildRndLine({ line_number: 1 }, [], 0).productionPlanText, "");
  const y = buildRndLine({ line_number: 1, layout_code: "L", layout_quote_code: "Q1", production_plan: "in", die_code: "D", die_quote_code: "Q2", rnd_note: "gc" }, [], 0);
  assert.equal(y.layoutCode, "L\nMã báo giá bảng in: Q1", "mã rồi mã báo giá; phương án ở cột riêng");
  assert.equal(y.dieCode, "D\nMã báo giá khuôn bế: Q2");
  assert.equal(buildRndLine({ line_number: 1, layout_code: "LYT", layout_quote_code: null }, [], 0).layoutCode, "LYT");
  assert.equal(layerFluteText(3, "A", "Cán lằn 1", "800x600"), "3 lớp — sóng A — Cán lằn 1 — Tấm: 800x600");
  assert.equal(layerFluteText(3, "A", "", "800x600"), "3 lớp — sóng A — Tấm: 800x600");
  assert.equal(layerFluteText(3, "A", "Cán lằn 1", null), "3 lớp — sóng A — Cán lằn 1");
});

test("buildRndLine: Thiết kế = «<loại thùng> — <kiểu dáng thùng>», thiếu vế nào bỏ vế đó", () => {
  const { buildRndLine } = require("../src/services/printForm");
  assert.equal(buildRndLine({ line_number: 1, box_category: "Thùng carton nắp gập (RSC)", box_style: "Dán" }, [], 0).design, "Thùng carton nắp gập (RSC) — Dán");
  assert.equal(buildRndLine({ line_number: 1, box_category: "Thùng RSC" }, [], 0).design, "Thùng RSC");
  assert.equal(buildRndLine({ line_number: 1, box_style: "Ghim" }, [], 0).design, "Ghim");
  assert.equal(buildRndLine({ line_number: 1 }, [], 0).design, "");
});

test("buildRndLine: Quy cách = «<phủ bì> (phủ bì)», không có phủ bì thì «<lọt lòng> (lọt lòng)»", () => {
  const { buildRndLine } = require("../src/services/printForm");
  assert.equal(buildRndLine({ line_number: 1, outer_length_mm: "421", outer_width_mm: "314", outer_height_mm: "281" }, [], 0).spec, "421x314x281 (phủ bì)");
  assert.equal(buildRndLine({ line_number: 1, inner_length_mm: "417", inner_width_mm: "310", inner_height_mm: "277" }, [], 0).spec, "417x310x277 (lọt lòng)");
  assert.equal(buildRndLine({ line_number: 1 }, [], 0).spec, "");
});

test("buildRndLine: SKU chỉ có 2 cạnh vẫn in Quy cách và kích thước trong tên sản phẩm", () => {
  const { buildRndLine } = require("../src/services/printForm");
  const outer = buildRndLine({ line_number: 1, item_name: "Tấm", outer_length_mm: "800.00", outer_width_mm: "600.00" }, [], 0);
  assert.equal(outer.spec, "800x600 (phủ bì)");
  assert.equal(outer.productText, "Tấm (800x600)");
  assert.equal(buildRndLine({ line_number: 1, inner_length_mm: "800", inner_width_mm: "600" }, [], 0).spec, "800x600 (lọt lòng)");
  assert.equal(buildRndLine({ line_number: 1, outer_length_mm: "800" }, [], 0).spec, "");
});
