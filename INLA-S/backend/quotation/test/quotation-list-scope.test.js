require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildListQuotationsQuery } = require("../src/services/quotations");
const { mapQuotationTableRow } = require("../src/services/mappers");

const ROLES = ["SALES", "QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"];
const NON_SALES = ROLES.filter((role) => role !== "SALES");
const DRAFT_EXCLUSION = "q.workflow_status <> 'draft'::workflow_status_enum";
const OWNER_PREDICATE = "lower(q.sales_owner_username) = lower($";
const PAGE = { page: 1, pageSize: 20, offset: 0 };

function eventFor(role, username = "Sales.Owner@Example.com") {
  return { __principal: { role, username, groups: [role] } };
}

function countOf(sql, fragment) {
  return sql.split(fragment).length - 1;
}

function built(role, filters = {}, username = "Sales.Owner@Example.com") {
  return buildListQuotationsQuery(eventFor(role, username), filters, PAGE);
}

test("list row omits clonedFromSnapshotId and currentCycleId", () => {
  const mapped = mapQuotationTableRow({
    quotation_code: "QUO-251130-001",
    customer_name: "ABC",
    sales_owner_username: "sales@example.com",
    customer_id: "11111111-1111-1111-1111-111111111111",
    contact_id: "22222222-2222-2222-2222-222222222222",
    customer_snapshot_id: null,
    contact_snapshot_id: null,
    cloned_from_snapshot_id: "33333333-3333-3333-3333-333333333333",
    workflow_status: "draft",
    business_outcome: "not_updated",
    current_cycle_id: "44444444-4444-4444-4444-444444444444",
    created_at: "2026-11-30T01:15:00.000Z",
    created_by: "sales@example.com",
    cancelled_at: null,
    cancelled_by: null,
  });
  assert.equal("clonedFromSnapshotId" in mapped, false);
  assert.equal("currentCycleId" in mapped, false);
  assert.equal(mapped.code, "QUO-251130-001");
  assert.equal(mapped.workflowStatus, "draft");
});

test("every role: SALES keeps own rows including draft; everyone else excludes draft and does not filter owner", () => {
  for (const role of ROLES) {
    const { countSql, listSql, countParams } = built(role);
    assert.equal(countOf(countSql, DRAFT_EXCLUSION), countOf(listSql, DRAFT_EXCLUSION));
    assert.equal(listSql.includes("ORDER BY"), true);
    assert.equal(countSql.includes("ORDER BY"), false);
    if (role === "SALES") {
      assert.equal(countOf(listSql, DRAFT_EXCLUSION), 0);
      assert.equal(countOf(listSql, OWNER_PREDICATE), 1);
      assert.match(listSql, /lower\(q\.sales_owner_username\) = lower\(\$1\)/);
      assert.deepEqual(countParams, ["Sales.Owner@Example.com"]);
      assert.equal(listSql.includes("Sales.Owner@Example.com"), false);
    } else {
      assert.equal(countOf(listSql, DRAFT_EXCLUSION), 1, role);
      assert.equal(listSql.includes("sales_owner_username"), false, role);
      assert.deepEqual(countParams, [], role);
    }
  }
});

test("SALES owner comparison stays parameterized for mixed-case and quote-bearing usernames", () => {
  for (const username of ["Sales.Owner@Example.com", "o'hara@example.com", "SALES@EXAMPLE.COM"]) {
    const { listSql, countParams } = built("SALES", {}, username);
    assert.match(listSql, /lower\(q\.sales_owner_username\) = lower\(\$1\)/);
    assert.equal(listSql.includes(username), false);
    assert.deepEqual(countParams, [username]);
    assert.equal(countOf(listSql, DRAFT_EXCLUSION), 0);
  }
});

test("scope clause survives workflowStatus, businessOutcome, and q on every role", () => {
  const filters = { workflowStatus: "approved", businessOutcome: "won", q: "QUO-25" };
  for (const role of ROLES) {
    const { listSql, countSql, countParams, listParams } = built(role, filters);
    assert.equal(countSql.includes(DRAFT_EXCLUSION), listSql.includes(DRAFT_EXCLUSION));
    const limitParams = listParams.slice(countParams.length);
    assert.deepEqual(limitParams, [20, 0]);
    if (role === "SALES") {
      assert.equal(countOf(listSql, DRAFT_EXCLUSION), 0);
      assert.match(listSql, /lower\(q\.sales_owner_username\) = lower\(\$1\)/);
      assert.match(listSql, /q\.workflow_status = \$2::workflow_status_enum/);
      assert.match(listSql, /q\.business_outcome = \$3::business_outcome_enum/);
      assert.match(listSql, /ILIKE \$4/);
      assert.deepEqual(countParams, ["Sales.Owner@Example.com", "approved", "won", "%QUO-25%"]);
    } else {
      assert.equal(countOf(listSql, DRAFT_EXCLUSION), 1, role);
      assert.equal(listSql.includes("sales_owner_username"), false, role);
      assert.match(listSql, /q\.workflow_status = \$1::workflow_status_enum/);
      assert.match(listSql, /q\.business_outcome = \$2::business_outcome_enum/);
      assert.match(listSql, /ILIKE \$3/);
      assert.deepEqual(countParams, ["approved", "won", "%QUO-25%"], role);
    }
  }
});

test("SALES may filter workflowStatus=draft; other roles still exclude draft", () => {
  const sales = built("SALES", { workflowStatus: "draft" }, "owner@example.com");
  assert.equal(countOf(sales.listSql, DRAFT_EXCLUSION), 0);
  assert.match(sales.listSql, /lower\(q\.sales_owner_username\) = lower\(\$1\)/);
  assert.match(sales.listSql, /q\.workflow_status = \$2::workflow_status_enum/);
  assert.deepEqual(sales.countParams, ["owner@example.com", "draft"]);

  for (const role of NON_SALES) {
    const row = built(role, { workflowStatus: "draft" }, "owner@example.com");
    assert.equal(countOf(row.listSql, DRAFT_EXCLUSION), 1, role);
    assert.equal(row.listSql.includes("sales_owner_username"), false, role);
    assert.match(row.listSql, /q\.workflow_status = \$1::workflow_status_enum/);
    assert.deepEqual(row.countParams, ["draft"], role);
  }
});

test("each non-SALES role excludes draft when no other filter is set, including ADMIN", () => {
  for (const role of NON_SALES) {
    const { listSql, countParams } = built(role, {}, "someone@example.com");
    assert.equal(countOf(listSql, DRAFT_EXCLUSION), 1, role);
    assert.equal(countOf(listSql, "sales_owner_username"), 0, role);
    assert.deepEqual(countParams, [], role);
    assert.equal(listSql.includes("someone@example.com"), false, role);
  }
});
