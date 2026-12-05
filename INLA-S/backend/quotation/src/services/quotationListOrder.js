/** GET /quotations status rank. Same-status tie-break is created_at DESC, quotation_code ASC. */
const LIST_STATUS_ORDER = {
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

function listStatusOrder(role) {
  const order = LIST_STATUS_ORDER[role];
  return order ? order.slice() : [];
}

function listStatusRank(role, status) {
  const order = LIST_STATUS_ORDER[role] || [];
  const index = order.indexOf(status);
  return index === -1 ? order.length : index;
}

/** Left-pad the sequence to 3 digits so string order equals numeric order (`…-99` before `…-100`). Codes issued before migration 048 have 2 digits. */
function paddedCode(code) {
  return String(code).replace(/-(\d{2})$/, "-0$1");
}

/** Mirrors `listOrderBySql` for tests: status rank, then newer `createdAt`, then `code` ASC. */
function compareQuotationListRows(role, a, b) {
  const rankDiff = listStatusRank(role, a.workflowStatus) - listStatusRank(role, b.workflowStatus);
  if (rankDiff !== 0) return rankDiff;
  const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  if (timeDiff !== 0) return timeDiff;
  const aCode = paddedCode(a.code);
  const bCode = paddedCode(b.code);
  if (aCode < bCode) return -1;
  if (aCode > bCode) return 1;
  return 0;
}

function listOrderBySql(role, alias = "q") {
  const order = LIST_STATUS_ORDER[role] || [];
  // Same left-pad as paddedCode(): `-99` becomes `-099`; 3-digit codes are unchanged.
  const paddedCodeSql = `regexp_replace(${alias}.quotation_code, '-(\\d{2})$', '-0\\1')`;
  const tieBreak = `${alias}.created_at DESC, ${paddedCodeSql} ASC`;
  if (!order.length) return tieBreak;
  const whens = order
    .map((status, index) => `WHEN '${status}'::workflow_status_enum THEN ${index}`)
    .join(" ");
  return `CASE ${alias}.workflow_status ${whens} ELSE ${order.length} END ASC, ${tieBreak}`;
}

module.exports = {
  LIST_STATUS_ORDER,
  listStatusOrder,
  listStatusRank,
  compareQuotationListRows,
  listOrderBySql,
};
