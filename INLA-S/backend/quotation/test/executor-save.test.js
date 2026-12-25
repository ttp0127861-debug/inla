const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");

// QUO-08 — PUT /quotations/{code}/executor/consolidation: lưu gộp mọi dòng (khuôn QA/R&D), không kiểm luật nghiệp vụ.

let dbLines; // [{ line_number, unit_price, line_remark, executor_rejected, executor_rejection_reason, ... }]
let dbHeader;
let rwrCalls;
let gate;
const stub = {
  query: async (text) => {
    if (/FROM quotation_executor_consolidation/.test(text)) return { rows: dbHeader ? [dbHeader] : [] };
    if (/FROM quotation_line_items li/.test(text)) return { rows: dbLines };
    if (/FROM quotation_line_items WHERE/.test(text)) return { rows: dbLines.map((l) => ({ line_number: l.line_number })) };
    return { rows: [] };
  },
  runWithRequestContext: async (_event, fn) => {
    const calls = [];
    fn({ query: (text, params) => (calls.push({ text, params }), { text, params }) });
    rwrCalls.push(calls);
    return calls.map(() => ({ rowCount: 1, rows: [{}] }));
  },
  isDatabaseConfigured: () => true,
};
require("./stub-external");
Object.assign(require("inla-s-db"), stub);
const original = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === "./rolePayloadGate") return { ...original.call(this, id), assertRolePayloadEditable: async () => gate };
  return original.apply(this, arguments);
};
const { updateExecutorConsolidation } = require("../src/services/payloads");
Module.prototype.require = original;

const row = { quotation_code: "QUO-260101-001-001", current_cycle_id: "cyc", workflow_status: "executor_consolidation" };

function line(n, extra = {}) {
  return {
    line_number: n,
    unit_price: null,
    line_remark: null,
    executor_rejected: false,
    executor_rejection_reason: null,
    printing_plate_cost: "100.00",
    die_cost: "50.00",
    ...extra,
  };
}

function reset(lines = [line(1), line(2)]) {
  dbLines = lines;
  dbHeader = { delivery_terms: null, consolidation_note: null, payment_terms: null, vat_rate: "10.00" };
  rwrCalls = [];
  gate = null;
}

const header = { vatRate: 10 };

test("cổng trạng thái/task trả lỗi trước khi đọc body", async () => {
  reset();
  gate = { statusCode: 409, body: "{}" };
  const res = await updateExecutorConsolidation({}, row, { nope: true });
  assert.equal(res.statusCode, 409);
  assert.equal(rwrCalls.length, 0);
});

test("tập dòng phải đúng: thiếu, lạ, trùng, lineItems không phải mảng → 400, không ghi gì", async () => {
  reset();
  for (const body of [
    { lineItems: [{ lineNumber: 1 }] },
    { lineItems: [{ lineNumber: 1 }, { lineNumber: 2 }, { lineNumber: 9 }] },
    { lineItems: [{ lineNumber: 1 }, { lineNumber: 1 }, { lineNumber: 2 }] },
    { lineItems: "x" },
    [],
  ]) {
    const res = await updateExecutorConsolidation({}, row, body);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(rwrCalls.length, 0);
});

test("sai kiểu hoặc quá độ dài → 400 nêu field, không ghi gì", async () => {
  reset();
  const cases = [
    [{ lineNumber: 1, unitPrice: "abc" }, /lineItems\[0\]\.unitPrice/],
    [{ lineNumber: 1, unitPrice: true }, /lineItems\[0\]\.unitPrice/],
    [{ lineNumber: 1, unitPrice: 1e16 }, /lineItems\[0\]\.unitPrice/],
    [{ lineNumber: 1, rejected: "yes" }, /lineItems\[0\]\.rejected/],
    [{ lineNumber: 1, rejectionReason: "x".repeat(4001) }, /lineItems\[0\]\.rejectionReason/],
    [{ lineNumber: 1, lineRemark: 5 }, /lineItems\[0\]\.lineRemark/],
    [{ lineNumber: 1, includesExecutorDetail: "true" }, /includesExecutorDetail/],
  ];
  for (const [first, re] of cases) {
    const res = await updateExecutorConsolidation({}, row, { ...header, lineItems: [first, { lineNumber: 2 }] });
    assert.equal(res.statusCode, 400, JSON.stringify(first));
    assert.match(JSON.parse(res.body).error.message, re);
  }
  const vat = await updateExecutorConsolidation({}, row, { vatRate: "x", lineItems: [{ lineNumber: 1 }, { lineNumber: 2 }] });
  assert.equal(vat.statusCode, 400);
  const pay = await updateExecutorConsolidation({}, row, {
    paymentTerms: "x".repeat(501),
    lineItems: [{ lineNumber: 1 }, { lineNumber: 2 }],
  });
  assert.equal(pay.statusCode, 400);
  assert.equal(rwrCalls.length, 0);
});

test("Lưu không kiểm luật: đơn giá 0, âm, trống; từ chối không lý do; VAT 500 đều lưu được", async () => {
  reset();
  const res = await updateExecutorConsolidation({}, row, {
    vatRate: 500,
    lineItems: [
      { lineNumber: 1, unitPrice: 0, rejectionReason: "lý do thừa" },
      { lineNumber: 2, unitPrice: -5, rejected: true },
    ],
  });
  assert.equal(res.statusCode, undefined);
  assert.equal(rwrCalls.length, 1);
  const lineUpdates = rwrCalls[0].filter((c) => /UPDATE quotation_line_execution/.test(c.text));
  assert.deepEqual(lineUpdates[0].params, ["QUO-260101-001-001", 1, 0, null, false, "lý do thừa"]);
  assert.deepEqual(lineUpdates[1].params, ["QUO-260101-001-001", 2, -5, null, true, null]);
  const headerUpdate = rwrCalls[0].find((c) => /UPDATE quotation_executor_consolidation/.test(c.text));
  assert.equal(headerUpdate.params[5], 500);
});

test("một transaction: dòng đổi + phần chung; dòng không đổi và dòng includesExecutorDetail=false không ghi", async () => {
  reset([line(1, { unit_price: "1200.00" }), line(2), line(3)]);
  await updateExecutorConsolidation({}, row, {
    vatRate: 8,
    paymentTerms: "Net 30",
    lineItems: [
      { lineNumber: 1, unitPrice: 1200 },
      { lineNumber: 2, unitPrice: 999, includesExecutorDetail: false },
      { lineNumber: 3, unitPrice: 1500, lineRemark: "  ghi chú  " },
    ],
  });
  assert.equal(rwrCalls.length, 1);
  const lineUpdates = rwrCalls[0].filter((c) => /UPDATE quotation_line_execution/.test(c.text));
  assert.equal(lineUpdates.length, 1);
  assert.deepEqual(lineUpdates[0].params, ["QUO-260101-001-001", 3, 1500, "ghi chú", false, null]);
  const headerUpdate = rwrCalls[0].find((c) => /UPDATE quotation_executor_consolidation/.test(c.text));
  assert.deepEqual(headerUpdate.params, ["cyc", "QUO-260101-001-001", null, null, "Net 30", 8]);
});

test("ghi đè: gửi null hoặc bỏ field là xóa giá trị đã lưu (không COALESCE)", async () => {
  reset([line(1, { unit_price: "1200.00", line_remark: "cũ" })]);
  dbHeader = { delivery_terms: "Kho KH", consolidation_note: "n", payment_terms: "Net 30", vat_rate: "8.00" };
  await updateExecutorConsolidation({}, row, { lineItems: [{ lineNumber: 1, unitPrice: null }] });
  const calls = rwrCalls[0];
  const lineUpdate = calls.find((c) => /UPDATE quotation_line_execution/.test(c.text));
  assert.deepEqual(lineUpdate.params.slice(2), [null, null, false, null]);
  assert.doesNotMatch(lineUpdate.text, /COALESCE/);
  const headerUpdate = calls.find((c) => /UPDATE quotation_executor_consolidation/.test(c.text));
  assert.deepEqual(headerUpdate.params.slice(2), [null, null, null, 10]);
  assert.doesNotMatch(headerUpdate.text, /COALESCE/);
});

test("không có gì đổi: không mở transaction, vẫn trả dữ liệu đã lưu", async () => {
  reset([line(1, { unit_price: "1200.00" })]);
  const res = await updateExecutorConsolidation({}, row, { vatRate: 10, lineItems: [{ lineNumber: 1, unitPrice: 1200 }] });
  assert.equal(rwrCalls.length, 0);
  assert.deepEqual(res.consolidation, { deliveryTerms: null, consolidationNote: null, paymentTerms: null, vatRate: 10 });
  assert.deepEqual(res.lineItems, [
    {
      lineNumber: 1,
      unitPrice: 1200,
      lineRemark: null,
      rejected: false,
      rejectionReason: null,
      printingPlateCost: 100,
      dieCost: 50,
    },
  ]);
});

test("response chỉ gồm các dòng gửi includesExecutorDetail=true", async () => {
  reset([line(1), line(2)]);
  const res = await updateExecutorConsolidation({}, row, {
    lineItems: [{ lineNumber: 1, includesExecutorDetail: false }, { lineNumber: 2, unitPrice: 10 }],
  });
  assert.deepEqual(
    res.lineItems.map((l) => l.lineNumber),
    [2]
  );
});

test("GET theo SKU: đơn giá, remark, từ chối + chi phí bản in/khuôn của R&D", async () => {
  const { loadLineItemExecutor, EXECUTOR_LINE_SELECT } = require("../src/services/lineItemExecutor");
  assert.match(EXECUTOR_LINE_SELECT, /quotation_line_items_rnd/);
  reset([line(2, { unit_price: "1500.50", executor_rejected: false, line_remark: "r" })]);
  assert.deepEqual(await loadLineItemExecutor("QUO-260101-001-001", 2), {
    lineNumber: 2,
    unitPrice: 1500.5,
    lineRemark: "r",
    rejected: false,
    rejectionReason: null,
    printingPlateCost: 100,
    dieCost: 50,
  });
  reset([]);
  const empty = await loadLineItemExecutor("QUO-260101-001-001", 3);
  assert.equal(empty.lineNumber, 3);
  assert.equal(empty.unitPrice, null);
  assert.equal(empty.rejected, false);
});

test("route GET …/line-items/{lineNumber}/executor có trong bảng route", () => {
  const src = require("node:fs").readFileSync(require.resolve("../src/index.js"), "utf8");
  assert.match(src, /"GET \/quotations\/\{code\}\/line-items\/\{lineNumber\}\/executor"\) return lineItems\.getExecutor/);
});

// EXEC-C (chuyển từ IT it/tests/executor/c-validation.spec.ts): Lưu chỉ kiểm kiểu, độ dài và đúng tập dòng
// (lỗi → 400, không ghi gì); luật nghiệp vụ (giá > 0, lý do khi từ chối, VAT 0–100) không chặn Lưu, chỉ chặn Hoàn thành.
{
  const keep3 = (n) => ({ lineNumber: n, includesExecutorDetail: false });
  const long = (n) => "x".repeat(n);
  const all = (extra, index = 0) => [1, 2, 3].map((n, i) => (i === index ? { lineNumber: n, ...extra } : keep3(n)));

  const BAD = [
    ["body là mảng", [], "Invalid body."],
    ["lineItems không phải mảng", { lineItems: {} }, "lineItems must be an array."],
    ["thiếu dòng 3", { lineItems: [keep3(1), keep3(2)] }, "lineItems is missing lineNumber 3."],
    ["dòng 99 không có", { lineItems: [keep3(1), keep3(2), keep3(3), keep3(99)] }, "lineItems references unknown lineNumber 99."],
    ["trùng dòng 2", { lineItems: [keep3(1), keep3(2), keep3(2), keep3(3)] }, "Duplicate lineNumber 2 in lineItems."],
    ["lineNumber chữ", { lineItems: [{ lineNumber: "1" }, keep3(2), keep3(3)] }, "Invalid lineItems[0].lineNumber."],
    ["unitPrice chữ", { lineItems: all({ unitPrice: "abc" }) }, "Invalid lineItems[0].unitPrice."],
    ["unitPrice boolean", { lineItems: all({ unitPrice: true }) }, "Invalid lineItems[0].unitPrice."],
    ["unitPrice quá lớn", { lineItems: all({ unitPrice: 1e16 }) }, "Invalid lineItems[0].unitPrice."],
    ["rejected chữ", { lineItems: all({ rejected: "yes" }) }, "Invalid lineItems[0].rejected."],
    ["includesExecutorDetail chữ", { lineItems: all({ includesExecutorDetail: "no" }) }, "Invalid lineItems[0].includesExecutorDetail."],
    ["lineRemark 4001", { lineItems: all({ lineRemark: long(4001) }) }, "Invalid lineItems[0].lineRemark."],
    ["rejectionReason 4001", { lineItems: all({ rejected: true, rejectionReason: long(4001) }, 1) }, "Invalid lineItems[1].rejectionReason."],
    ["lineRemark số", { lineItems: all({ lineRemark: 5 }) }, "Invalid lineItems[0].lineRemark."],
    ["vatRate chữ", { vatRate: "x", lineItems: all({}) }, "Invalid vatRate."],
    ["deliveryTerms 501", { deliveryTerms: long(501), lineItems: all({}) }, "Invalid deliveryTerms."],
    ["paymentTerms 501", { paymentTerms: long(501), lineItems: all({}) }, "Invalid paymentTerms."],
    ["consolidationNote 4001", { consolidationNote: long(4001), lineItems: all({}) }, "Invalid consolidationNote."],
  ];

  BAD.forEach(([name, body, message], i) => {
    test(`EXEC-C1 (${i + 1}) ${name} → 400 «${message}», không ghi gì`, async () => {
      reset([line(1), line(2), line(3)]);
      const res = await updateExecutorConsolidation({}, row, body);
      assert.equal(res.statusCode, 400, JSON.stringify(res));
      assert.ok(JSON.parse(res.body).error.message.includes(message), res.body);
      assert.equal(rwrCalls.length, 0);
    });
  });

  test("EXEC-C1b độ dài đúng biên (4000 / 500 ký tự) lưu được", async () => {
    reset([line(1), line(2), line(3)]);
    const res = await updateExecutorConsolidation({}, row, {
      vatRate: 8,
      paymentTerms: long(500),
      deliveryTerms: long(500),
      consolidationNote: long(4000),
      lineItems: [
        { lineNumber: 1, unitPrice: 1234, lineRemark: long(4000) },
        { lineNumber: 2, rejected: true, rejectionReason: long(4000) },
        keep3(3),
      ],
    });
    assert.equal(res.statusCode, undefined, JSON.stringify(res));
    const updates = rwrCalls[0].filter((c) => /UPDATE quotation_line_execution/.test(c.text));
    assert.equal(updates[0].params[3].length, 4000);
    assert.equal(updates[1].params[5].length, 4000);
    const header = rwrCalls[0].find((c) => /UPDATE quotation_executor_consolidation/.test(c.text));
    assert.equal(header.params[2].length, 500);
    assert.equal(header.params[3].length, 4000);
    assert.equal(header.params[4].length, 500);
  });

  test("EXEC-C2 giá trị sai luật vẫn Lưu được: giá 0, giá âm, từ chối thiếu lý do, từ chối kèm giá, VAT 500; không đổi trạng thái", async () => {
    reset([line(1), line(2), line(3)]);
    const res = await updateExecutorConsolidation({}, row, {
      vatRate: 500,
      lineItems: [
        { lineNumber: 1, unitPrice: 0 },
        { lineNumber: 2, unitPrice: -5, rejectionReason: "lý do thừa" },
        { lineNumber: 3, rejected: true, rejectionReason: null, unitPrice: 100 },
      ],
    });
    assert.equal(res.statusCode, undefined, JSON.stringify(res));
    const calls = rwrCalls[0];
    const updates = calls.filter((c) => /UPDATE quotation_line_execution/.test(c.text));
    assert.deepEqual(updates.map((u) => u.params.slice(1)), [
      [1, 0, null, false, null],
      [2, -5, null, false, "lý do thừa"],
      [3, 100, null, true, null],
    ]);
    assert.equal(calls.find((c) => /UPDATE quotation_executor_consolidation/.test(c.text)).params[5], 500);
    assert.equal(calls.some((c) => /(UPDATE|INSERT INTO)\s+(quotations|quotation_workflow_events|quotation_tasks)\b/.test(c.text)), false, "Lưu không đổi trạng thái / task");
  });
}
