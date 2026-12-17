const test = require("node:test");
const assert = require("node:assert/strict");
require("./stub-external");
const { parseClone } = require("../src/services/validation");

/*
 * POST /quotations/{code}/clone: body `{ copyThroughStep?: CloneStep, copyAttachmentIds?: uuid[] }` (openapi `cloneQuotation`,
 * làm lại 2026-12-17). Oracle theo openapi: `copyThroughStep` thuộc enum CloneStep (lạ → 400); vắng → undefined (handler quyết
 * thiếu là 400 với ADMIN); `copyAttachmentIds` phần tử không phải uuid là 400, không bỏ qua im lặng.
 * Quyền (Sales gửi copyThroughStep → 403, ADMIN thiếu step → 400) nằm ở handler: clone-quotation.test.js.
 */

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

function validationError(field) {
  return (err) => err.name === "ValidationError" && err.message === `Invalid ${field}.`;
}

for (const [label, body] of [
  ["undefined", undefined],
  ["null", null],
  ["object rỗng", {}],
  ["object không có khóa nào của clone", { khac: 1 }],
]) {
  test(`B-001 body ${label} → copyAttachmentIds rỗng, không có copyThroughStep`, () => {
    assert.deepEqual(parseClone(body), { copyAttachmentIds: [], copyThroughStep: undefined });
  });
}

test("B-002 mảng uuid hợp lệ → trả về danh sách đã chuẩn hóa (trim, chữ thường)", () => {
  const out = parseClone({ copyAttachmentIds: [U1, `  ${U2.toUpperCase()} `] });
  assert.deepEqual(out.copyAttachmentIds, [U1, U2]);
});

for (const [label, value] of [
  ["chuỗi", U1],
  ["số", 5],
  ["object", { id: U1 }],
  ["null", null],
  ["boolean", true],
]) {
  test(`B-003 copyAttachmentIds là ${label} (không phải mảng) → ValidationError`, () => {
    assert.throws(() => parseClone({ copyAttachmentIds: value }), validationError("copyAttachmentIds"));
  });
}

for (const [label, list] of [
  ["chuỗi không phải uuid", ["abc"]],
  ["số", [123]],
  ["null", [null]],
  ["chuỗi rỗng", [""]],
  ["undefined", [undefined]],
  ["hỗn hợp uuid hợp lệ và sai (không bỏ phần tử sai trong im lặng)", [U1, "bậy", U2]],
  ["uuid sai phiên bản/định dạng", ["11111111-1111-9111-8111-111111111111"]],
]) {
  test(`B-004 phần tử ${label} → ValidationError`, () => {
    assert.throws(() => parseClone({ copyAttachmentIds: list }), validationError("copyAttachmentIds"));
  });
}

test("B-005 mảng rỗng [] → hợp lệ, trả []", () => {
  assert.deepEqual(parseClone({ copyAttachmentIds: [] }).copyAttachmentIds, []);
});

// ——— copyThroughStep (enum CloneStep) ———

for (const step of ["sales_draft", "sales_submitted", "qa_rnd", "executor"]) {
  test(`B-006 copyThroughStep «${step}» thuộc CloneStep → được giữ nguyên`, () => {
    assert.equal(parseClone({ copyThroughStep: step }).copyThroughStep, step);
  });
}

test("B-006 copyThroughStep kèm copyAttachmentIds hợp lệ → trả cả hai", () => {
  assert.deepEqual(parseClone({ copyThroughStep: "qa_rnd", copyAttachmentIds: [U1] }), {
    copyAttachmentIds: [U1],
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

test("B-008 copyThroughStep sai được báo trước copyAttachmentIds sai", () => {
  assert.throws(
    () => parseClone({ copyThroughStep: "x", copyAttachmentIds: "y" }),
    validationError("copyThroughStep")
  );
});
