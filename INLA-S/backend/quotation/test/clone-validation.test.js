const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const { parseClone } = require("../src/services/validation");

/*
 * POST /quotations/{code}/clone: body `{ copyThroughStep?: CloneStep }` (openapi `cloneQuotation`, làm lại 2026-12-17).
 * Oracle theo openapi: `copyThroughStep` thuộc enum CloneStep (lạ → 400); vắng → undefined (handler quyết thiếu là 400 với
 * ADMIN). File đính kèm đi theo bước (2026-12-18): `copyAttachmentIds` đã bỏ khỏi hợp đồng, client cũ còn gửi thì bị bỏ qua
 * (không 400, không có trong kết quả).
 * Quyền (Sales gửi copyThroughStep → 403, ADMIN thiếu step → 400) nằm ở handler: clone-quotation.test.js.
 */

const U1 = "11111111-1111-4111-8111-111111111111";

function validationError(field) {
  return (err) => err.name === "ValidationError" && err.message === `Invalid ${field}.`;
}

for (const [label, body] of [
  ["undefined", undefined],
  ["null", null],
  ["object rỗng", {}],
  ["object không có khóa nào của clone", { khac: 1 }],
]) {
  test(`B-001 body ${label} → không có copyThroughStep`, () => {
    assert.deepEqual(parseClone(body), { copyThroughStep: undefined });
  });
}

for (const [label, value] of [
  ["mảng uuid", [U1]],
  ["mảng rỗng", []],
  ["chuỗi (sai kiểu)", U1],
  ["phần tử không phải uuid", ["abc"]],
  ["null", null],
]) {
  test(`B-002 copyAttachmentIds (${label}) đã bỏ khỏi hợp đồng → bị bỏ qua, không lỗi, không có trong kết quả`, () => {
    assert.deepEqual(parseClone({ copyAttachmentIds: value }), { copyThroughStep: undefined });
  });
}

// ——— copyThroughStep (enum CloneStep) ———

for (const step of ["sales_draft", "sales_submitted", "qa_rnd", "executor"]) {
  test(`B-006 copyThroughStep «${step}» thuộc CloneStep → được giữ nguyên`, () => {
    assert.equal(parseClone({ copyThroughStep: step }).copyThroughStep, step);
  });
}

test("B-006 copyThroughStep kèm copyAttachmentIds cũ → chỉ trả copyThroughStep", () => {
  assert.deepEqual(parseClone({ copyThroughStep: "qa_rnd", copyAttachmentIds: [U1] }), {
    copyThroughStep: "qa_rnd",
  });
});

for (const [label, value] of [
  ["null", null],
  ["chuỗi rỗng", ""],
]) {
  test(`B-007 copyThroughStep ${label} → coi như vắng (undefined), handler quyết thiếu`, () => {
    assert.equal(parseClone({ copyThroughStep: value }).copyThroughStep, undefined);
  });
}

for (const [label, value] of [
  ["giá trị lạ", "approved"],
  ["status thay vì step", "qa_rnd_review"],
  ["sai hoa thường", "QA_RND"],
  ["có khoảng trắng", " executor"],
  ["số", 1],
  ["boolean", true],
  ["mảng", ["executor"]],
  ["object", { step: "executor" }],
]) {
  test(`B-008 copyThroughStep ${label} → ValidationError`, () => {
    assert.throws(() => parseClone({ copyThroughStep: value }), validationError("copyThroughStep"));
  });
}
