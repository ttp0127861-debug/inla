require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  requireRole,
  requireSales,
  requireTaskRole,
  requireWorkflowMutation,
  hasGroup,
} = require("../src/middleware/auth");
const { canReadQuotation, appendReadScopeWhere } = require("../src/services/access");

// Quyền nghiệp vụ là HỢP các nhóm Cognito (user 2026-12-09); `role` chính chỉ để ghi nhật ký.
const GROUP_ORDER = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"];

function eventFor(groups, username = "owner@example.com") {
  const role = GROUP_ORDER.find((group) => groups.includes(group)) || "";
  return {
    requestContext: { authorizer: { jwt: { claims: { "cognito:groups": groups } } } },
    __principal: { role, username, groups },
  };
}

const row = (status, owner = "owner@example.com") => ({
  quotation_code: "QUO-261201-963-01",
  workflow_status: status,
  sales_owner_username: owner,
});

const status = (denied) => (denied ? denied.statusCode : null);

test("hasGroup: dựa trên toàn bộ nhóm, không chỉ role chính", () => {
  assert.equal(hasGroup(eventFor(["ADMIN", "EXECUTOR"]), "EXECUTOR"), true);
  assert.equal(hasGroup(eventFor(["ADMIN", "EXECUTOR"]), "QA"), false);
});

test("ADMIN đứng riêng: chỉ đọc, mọi thao tác nghiệp vụ → 403", () => {
  const admin = eventFor(["ADMIN"]);
  assert.equal(status(requireWorkflowMutation(admin)), 403);
  for (const role of ["QA", "R&D", "EXECUTOR", "SALES"]) {
    assert.equal(status(requireRole(admin, role)), 403, role);
  }
  assert.equal(status(requireSales(admin)), 403);
});

test("ADMIN + EXECUTOR thao tác được phần EXECUTOR, không được phần của nhóm khác", () => {
  const user = eventFor(["ADMIN", "EXECUTOR"]);
  assert.equal(requireWorkflowMutation(user), null);
  assert.equal(requireRole(user, "EXECUTOR"), null);
  assert.equal(requireTaskRole(user, "executor_consolidation"), null);
  for (const role of ["QA", "R&D", "SALES"]) {
    assert.equal(status(requireRole(user, role)), 403, role);
  }
  assert.equal(status(requireTaskRole(user, "qa_rnd_review")), 403);
});

test("ADMIN + QA và ADMIN + R&D thao tác được form của nhóm mình", () => {
  assert.equal(requireRole(eventFor(["ADMIN", "QA"]), "QA"), null);
  assert.equal(status(requireRole(eventFor(["ADMIN", "QA"]), "R&D")), 403);
  assert.equal(requireRole(eventFor(["ADMIN", "R&D"]), "R&D"), null);
  assert.equal(requireTaskRole(eventFor(["ADMIN", "R&D"]), "qa_rnd_review"), null);
});

test("ADMIN + SALES qua requireSales; ADMIN + DIRECTOR vẫn không có nhóm thao tác nào", () => {
  assert.equal(requireSales(eventFor(["ADMIN", "SALES"])), null);
  const director = eventFor(["ADMIN", "DIRECTOR"]);
  assert.equal(requireWorkflowMutation(director), null);
  for (const role of ["QA", "R&D", "EXECUTOR", "SALES"]) {
    assert.equal(status(requireRole(director, role)), 403, role);
  }
});

test("nhiều nhóm nghiệp vụ không có ADMIN: hợp các nhóm, thứ tự nhóm không đổi kết quả", () => {
  for (const groups of [["QA", "EXECUTOR"], ["EXECUTOR", "QA"]]) {
    const user = eventFor(groups);
    assert.equal(requireRole(user, "QA"), null);
    assert.equal(requireRole(user, "EXECUTOR"), null);
    assert.equal(status(requireRole(user, "R&D")), 403);
  }
});

test("đọc: ADMIN + SALES thấy báo giá nháp của mình, không thấy nháp người khác, thấy mọi báo giá đã gửi", () => {
  const user = eventFor(["ADMIN", "SALES"]);
  assert.equal(canReadQuotation(user, row("draft")), true);
  assert.equal(canReadQuotation(user, row("draft", "other@example.com")), false);
  assert.equal(canReadQuotation(user, row("approved", "other@example.com")), true);
});

test("đọc: SALES + QA cùng quy tắc hợp; EXECUTOR + QA không thấy nháp", () => {
  const salesQa = eventFor(["SALES", "QA"]);
  assert.equal(canReadQuotation(salesQa, row("draft")), true);
  assert.equal(canReadQuotation(salesQa, row("qa_rnd_review", "other@example.com")), true);
  assert.equal(canReadQuotation(eventFor(["EXECUTOR", "QA"]), row("draft")), false);
});

test("danh sách: ADMIN + SALES = không nháp HOẶC của mình; chỉ SALES = của mình; chỉ ADMIN = không nháp", () => {
  const both = appendReadScopeWhere(eventFor(["ADMIN", "SALES"]), [], []);
  assert.equal(both.where.length, 1);
  assert.match(both.where[0], /workflow_status <> 'draft'::workflow_status_enum OR lower\(q\.sales_owner_username\) = lower\(\$1\)/);
  assert.deepEqual(both.params, ["owner@example.com"]);

  const salesOnly = appendReadScopeWhere(eventFor(["SALES"]), [], []);
  assert.deepEqual(salesOnly.where, ["lower(q.sales_owner_username) = lower($1)"]);

  const adminOnly = appendReadScopeWhere(eventFor(["ADMIN"]), [], []);
  assert.deepEqual(adminOnly.where, ["q.workflow_status <> 'draft'::workflow_status_enum"]);
  assert.deepEqual(adminOnly.params, []);
});
