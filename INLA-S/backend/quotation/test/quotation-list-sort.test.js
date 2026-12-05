require("./stub-external");
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  listStatusOrder,
  listOrderBySql,
  compareQuotationListRows,
} = require("../src/services/quotationListOrder");
const { buildListQuotationsQuery } = require("../src/services/quotations");

/** Literals locked here. Implementation must match; do not import the expected order. */
const EXPECTED = {
  SALES: [
    "draft",
    "approved",
    "rejected",
    "director_review",
    "executor_consolidation",
    "qa_rnd_review",
    "cancelled",
  ],
  QA: [
    "qa_rnd_review",
    "executor_consolidation",
    "director_review",
    "approved",
    "rejected",
    "cancelled",
  ],
  "R&D": [
    "qa_rnd_review",
    "executor_consolidation",
    "director_review",
    "approved",
    "rejected",
    "cancelled",
  ],
  EXECUTOR: [
    "executor_consolidation",
    "qa_rnd_review",
    "director_review",
    "approved",
    "rejected",
    "cancelled",
  ],
  ACCOUNTING: [
    "executor_consolidation",
    "qa_rnd_review",
    "director_review",
    "approved",
    "rejected",
    "cancelled",
  ],
  DIRECTOR: [
    "director_review",
    "approved",
    "rejected",
    "executor_consolidation",
    "qa_rnd_review",
    "cancelled",
  ],
  ADMIN: [
    "executor_consolidation",
    "qa_rnd_review",
    "director_review",
    "approved",
    "rejected",
    "cancelled",
  ],
};

const ALL_STATUSES = [
  "draft",
  "cancelled",
  "qa_rnd_review",
  "executor_consolidation",
  "director_review",
  "approved",
  "rejected",
];

const PAGE = { page: 2, pageSize: 20, offset: 20 };

function eventFor(role) {
  return { __principal: { role, username: "user@example.com", groups: [role] } };
}

function row(workflowStatus, createdAt, code) {
  return { workflowStatus, createdAt, code };
}

test("each role status order matches the list contract", () => {
  for (const [role, expected] of Object.entries(EXPECTED)) {
    assert.deepEqual(listStatusOrder(role), expected, role);
    assert.equal(new Set(expected).size, expected.length, role);
  }
});

test("SALES order is every workflow status; other roles are every status except draft", () => {
  assert.deepEqual([...listStatusOrder("SALES")].sort(), [...ALL_STATUSES].sort());
  for (const role of ["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"]) {
    assert.deepEqual(
      [...listStatusOrder(role)].sort(),
      ALL_STATUSES.filter((status) => status !== "draft").sort(),
      role
    );
  }
});

test("QA and R&D use the same order", () => {
  assert.deepEqual(listStatusOrder("QA"), listStatusOrder("R&D"));
  assert.deepEqual(listStatusOrder("QA"), EXPECTED.QA);
});

test("ORDER BY CASE lists each status at its rank, then created_at DESC, quotation_code ASC", () => {
  for (const [role, expected] of Object.entries(EXPECTED)) {
    const sql = listOrderBySql(role);
    let cursor = -1;
    expected.forEach((status, index) => {
      const fragment = `WHEN '${status}'::workflow_status_enum THEN ${index}`;
      const at = sql.indexOf(fragment);
      assert.ok(at > cursor, `${role} missing ${fragment}`);
      cursor = at;
    });
    assert.ok(
      sql.endsWith(
        `ELSE ${expected.length} END ASC, q.created_at DESC, regexp_replace(q.quotation_code, '-(\\d{2})$', '-0\\1') ASC`
      ),
      role
    );
  }
});

test("equal createdAt: code ties compare left-padded, so …-99 sorts before …-100 and …-099 ties with …-99", () => {
  const at = "2026-12-05T03:00:00.000Z";
  const a99 = row("draft", at, "QUO-261205-123-99");
  const a100 = row("draft", at, "QUO-261205-123-100");
  const a099 = row("draft", at, "QUO-261205-123-099");
  assert.ok(compareQuotationListRows("SALES", a99, a100) < 0);
  assert.ok(compareQuotationListRows("SALES", a100, a99) > 0);
  assert.equal(compareQuotationListRows("SALES", a099, a99), 0);
});

test("GET /quotations list SQL uses that ORDER BY for every role", () => {
  for (const role of Object.keys(EXPECTED)) {
    const built = buildListQuotationsQuery(eventFor(role), {}, PAGE);
    const orderBy = listOrderBySql(role);
    assert.ok(built.listSql.includes(`ORDER BY ${orderBy}`), role);
    assert.equal(built.countSql.includes("ORDER BY"), false, role);
    const limitIndex = built.countParams.length + 1;
    const offsetIndex = limitIndex + 1;
    assert.match(built.listSql, new RegExp(`LIMIT \\$${limitIndex} OFFSET \\$${offsetIndex}`), role);
    assert.deepEqual(built.listParams.slice(built.countParams.length), [20, 20], role);
  }
});

test("workflow rank beats createdAt for every adjacent pair of every role", () => {
  for (const [role, expected] of Object.entries(EXPECTED)) {
    for (let i = 0; i < expected.length - 1; i += 1) {
      const earlier = row(expected[i], "2020-01-01T00:00:00.000Z", "QUO-200101-999");
      const later = row(expected[i + 1], "2030-01-01T00:00:00.000Z", "QUO-300101-001");
      assert.ok(
        compareQuotationListRows(role, earlier, later) < 0,
        `${role}: ${expected[i]} before ${expected[i + 1]}`
      );
    }
  }
});

test("shuffled rows for every status sort back to the role order", () => {
  for (const [role, expected] of Object.entries(EXPECTED)) {
    const shuffled = expected
      .map((status, index) =>
        row(status, `2026-01-${String(expected.length - index).padStart(2, "0")}T00:00:00.000Z`, `QUO-260101-${String(index).padStart(3, "0")}`)
      )
      .reverse();
    shuffled.sort((a, b) => compareQuotationListRows(role, a, b));
    assert.deepEqual(
      shuffled.map((item) => item.workflowStatus),
      expected,
      role
    );
  }
});

test("same status: newer createdAt first, then quotation code ascending, for every role and every status", () => {
  for (const [role, expected] of Object.entries(EXPECTED)) {
    for (const status of expected) {
      const rows = [
        row(status, "2026-01-01T00:00:00.000Z", "QUO-260101-002"),
        row(status, "2026-06-01T00:00:00.000Z", "QUO-260601-009"),
        row(status, "2026-06-01T00:00:00.000Z", "QUO-260601-001"),
        row(status, "2026-03-01T00:00:00.000Z", "QUO-260301-001"),
      ];
      rows.sort((a, b) => compareQuotationListRows(role, a, b));
      assert.deepEqual(
        rows.map((item) => item.code),
        ["QUO-260601-001", "QUO-260601-009", "QUO-260301-001", "QUO-260101-002"],
        `${role}:${status}`
      );
    }
  }
});

test("status outside a role order sorts after the last listed status", () => {
  for (const role of ["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"]) {
    const cancelled = row("cancelled", "2030-01-01T00:00:00.000Z", "QUO-300101-001");
    const draft = row("draft", "2020-01-01T00:00:00.000Z", "QUO-200101-001");
    assert.ok(compareQuotationListRows(role, cancelled, draft) < 0, role);
  }
  const unknown = row("executor_intake", "2030-01-01T00:00:00.000Z", "QUO-300101-001");
  const cancelled = row("cancelled", "2020-01-01T00:00:00.000Z", "QUO-200101-099");
  for (const role of Object.keys(EXPECTED)) {
    assert.ok(compareQuotationListRows(role, cancelled, unknown) < 0, role);
    assert.match(listOrderBySql(role), /ELSE \d+ END ASC/);
  }
});
