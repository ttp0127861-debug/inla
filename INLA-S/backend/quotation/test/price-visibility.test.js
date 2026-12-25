require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const { applyPriceVisibility, canViewExecutorPrice, redactUnitPrice } = require("../src/lib/priceVisibility");
const { json, fail, noContent } = require("../src/lib/http");

// Đơn giá EXECUTOR (`unitPrice`): QA và R&D không xem được; quyền là HỢP các nhóm (như auth.js).
const eventFor = (groups) => ({ __principal: { role: groups[0] || "", username: "u@x.vn", groups } });

const landing = () => ({
  quotation: { code: "QUO-261201-963-01" },
  lineItems: [
    { lineNumber: 1, unitPrice: 1200, closingData: { unitPrice: 1200, executorRejected: false, actualUnitPrice: 1300 } },
    { lineNumber: 2, unitPrice: null, closingData: { unitPrice: null, executorRejected: true } },
  ],
  previousCycleResult: { lines: [{ lineNumber: 1, unitPrice: 999 }] },
});

test("nhóm xem được đơn giá: ADMIN, DIRECTOR, EXECUTOR, SALES, ACCOUNTING", () => {
  for (const g of ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "ACCOUNTING"]) {
    assert.equal(canViewExecutorPrice(eventFor([g])), true, g);
  }
});

test("QA, R&D (đứng riêng hoặc cùng nhau) và user không nhóm: không xem được", () => {
  for (const groups of [["QA"], ["R&D"], ["QA", "R&D"], []]) {
    assert.equal(canViewExecutorPrice(eventFor(groups)), false, groups.join("+") || "(không nhóm)");
  }
});

test("hợp nhóm: QA + EXECUTOR (hoặc R&D + SALES) vẫn xem được", () => {
  assert.equal(canViewExecutorPrice(eventFor(["QA", "EXECUTOR"])), true);
  assert.equal(canViewExecutorPrice(eventFor(["R&D", "SALES"])), true);
});

test("QA/R&D: landing mất mọi unitPrice (line, closingData, vòng trước), giữ phần còn lại", () => {
  for (const g of ["QA", "R&D"]) {
    const res = applyPriceVisibility(eventFor([g]), json(200, landing()));
    const body = JSON.parse(res.body);
    assert.equal(res.statusCode, 200);
    assert.equal(body.lineItems[0].unitPrice, null);
    assert.equal(body.lineItems[0].closingData.unitPrice, null);
    assert.equal(body.previousCycleResult.lines[0].unitPrice, null);
    assert.equal(body.lineItems[0].closingData.executorRejected, false);
    assert.equal(body.lineItems[1].closingData.executorRejected, true);
    assert.equal(body.lineItems[0].lineNumber, 1);
    assert.equal(body.quotation.code, "QUO-261201-963-01");
    assert.doesNotMatch(res.body, /1200|999/);
  }
});

test("GET dòng EXECUTOR cũng bị xóa unitPrice với QA/R&D", () => {
  const res = applyPriceVisibility(eventFor(["R&D"]), json(200, { lineNumber: 1, unitPrice: 55, lineRemark: "r" }));
  assert.deepEqual(JSON.parse(res.body), { lineNumber: 1, unitPrice: null, lineRemark: "r" });
});

test("người được xem giá nhận nguyên response (cùng object)", () => {
  for (const g of ["EXECUTOR", "SALES", "ADMIN"]) {
    const res = json(200, landing());
    assert.equal(applyPriceVisibility(eventFor([g]), res), res, g);
    assert.equal(JSON.parse(res.body).lineItems[0].unitPrice, 1200);
  }
});

test("lỗi, 204 và body không phải JSON đi qua nguyên vẹn", () => {
  const err = fail(403, "FORBIDDEN", "unitPrice");
  assert.equal(applyPriceVisibility(eventFor(["QA"]), err), err);
  const none = noContent();
  assert.equal(applyPriceVisibility(eventFor(["QA"]), none), none);
  const text = { statusCode: 200, headers: {}, body: "unitPrice not json" };
  assert.equal(applyPriceVisibility(eventFor(["QA"]), text), text);
});

test("redactUnitPrice không đổi object gốc", () => {
  const src = landing();
  redactUnitPrice(src);
  assert.equal(src.lineItems[0].unitPrice, 1200);
});

test("QA/R&D: audit old_data/new_data (snake_case unit_price) bị xóa; EXECUTOR vẫn thấy", () => {
  const body = {
    auditEvents: [
      { tableName: "quotation_line_execution", oldData: { unit_price: 1, sales_actual_unit_price: 7 }, newData: { unit_price: 52000, line: 1 } },
    ],
  };
  for (const g of ["QA", "R&D"]) {
    const res = applyPriceVisibility(eventFor([g]), json(200, body));
    const ev = JSON.parse(res.body).auditEvents[0];
    assert.equal(ev.newData.unit_price, null);
    assert.equal(ev.oldData.unit_price, null);
    assert.equal(ev.newData.line, 1);
    assert.doesNotMatch(res.body, /52000/);
  }
  const res = json(200, body);
  assert.equal(applyPriceVisibility(eventFor(["EXECUTOR"]), res), res);
});

test("QA/R&D: giá bán thực tế (actualUnitPrice, sales_actual_unit_price) bị xóa, kể cả khi body chỉ có khóa đó", () => {
  const bodies = [
    [{ closingData: { actualUnitPrice: 5200 } }, (b) => b.closingData.actualUnitPrice],
    [{ newData: { sales_actual_unit_price: 5200 } }, (b) => b.newData.sales_actual_unit_price],
  ];
  for (const [body, pick] of bodies) {
    for (const g of ["QA", "R&D"]) {
      const res = applyPriceVisibility(eventFor([g]), json(200, body));
      assert.equal(pick(JSON.parse(res.body)), null, g);
    }
    for (const g of ["EXECUTOR", "SALES"]) {
      const res = json(200, body);
      assert.equal(applyPriceVisibility(eventFor([g]), res), res, g);
      assert.equal(pick(JSON.parse(res.body)), 5200, g);
    }
  }
});
