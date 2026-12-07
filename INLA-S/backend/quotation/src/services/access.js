const { query } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { QUOTATION_HEADER_JOINS, QUOTATION_HEADER_DISPLAY_COLUMNS } = require("./headerSnapshots");

/** Read every quotation except drafts. A draft is visible to its SALES owner only. */
const NON_DRAFT_READER_ROLES = new Set(["QA", "R&D", "EXECUTOR", "ACCOUNTING", "DIRECTOR", "ADMIN"]);

const SELECT_QUOTATION = `
  SELECT q.*,
         ${QUOTATION_HEADER_DISPLAY_COLUMNS},
         wc.cycle_number,
         wc.cycle_type,
         wc.submitted_at AS cycle_submitted_at,
         wc.resubmit_reason,
         ec.final_quotation_value AS consolidation_final_quotation_value
  FROM quotations q
  ${QUOTATION_HEADER_JOINS}
  LEFT JOIN workflow_cycles wc ON wc.id = q.current_cycle_id
  LEFT JOIN quotation_executor_consolidation ec ON ec.workflow_cycle_id = q.current_cycle_id
`;

function sameSalesOwner(row, username) {
  if (!row?.sales_owner_username || username == null) return false;
  return (
    String(row.sales_owner_username).toLowerCase() === String(username).toLowerCase()
  );
}

function salesOwnerMismatch(row, username) {
  return !sameSalesOwner(row, username);
}

function canReadQuotation(event, row) {
  const { role, username } = getPrincipal(event);
  if (role === "SALES") return sameSalesOwner(row, username);
  if (NON_DRAFT_READER_ROLES.has(role)) return row.workflow_status !== "draft";
  return false;
}

function appendReadScopeWhere(event, where, params, alias = "q") {
  const { role, username } = getPrincipal(event);
  if (role === "SALES") {
    params.push(username);
    where.push(`lower(${alias}.sales_owner_username) = lower($${params.length})`);
  } else if (NON_DRAFT_READER_ROLES.has(role)) {
    where.push(`${alias}.workflow_status <> 'draft'::workflow_status_enum`);
  }
  return { where, params };
}

async function findQuotationHeaderByCode(code) {
  const result = await query(`SELECT * FROM quotations WHERE quotation_code = $1`, [code]);
  return result.rows[0] || null;
}

async function findQuotationByCode(code) {
  const result = await query(`${SELECT_QUOTATION} WHERE q.quotation_code = $1`, [code]);
  return result.rows[0] || null;
}

async function findQuotationById(id) {
  return findQuotationByCode(id);
}

async function loadQuotationForRead(event, code) {
  const row = await findQuotationByCode(code);
  if (!row) return { response: fail(404, "NOT_FOUND", "Quotation not found.") };
  if (!canReadQuotation(event, row)) {
    return { response: fail(404, "NOT_FOUND", "Quotation not found.") };
  }
  return { row };
}

/** GET landing read — `quotations` only (no header snapshot / cycle joins). */
async function loadQuotationLandingForRead(event, code) {
  const row = await findQuotationHeaderByCode(code);
  if (!row) return { response: fail(404, "NOT_FOUND", "Quotation not found.") };
  if (!canReadQuotation(event, row)) {
    return { response: fail(404, "NOT_FOUND", "Quotation not found.") };
  }
  return { row };
}

async function loadQuotationForSalesOwner(event, code) {
  const read = await loadQuotationForRead(event, code);
  if (read.response) return read;
  if (getPrincipal(event).role !== "SALES") {
    return { response: fail(403, "FORBIDDEN", "Only SALES can perform this action.") };
  }
  if (salesOwnerMismatch(read.row, getPrincipal(event).username)) {
    return { response: fail(404, "NOT_FOUND", "Quotation not found.") };
  }
  return read;
}

async function fetchQuotationRow(code) {
  return findQuotationByCode(code);
}

module.exports = {
  findQuotationHeaderByCode,
  findQuotationByCode,
  findQuotationById,
  fetchQuotationRow,
  loadQuotationForRead,
  loadQuotationLandingForRead,
  loadQuotationForSalesOwner,
  canReadQuotation,
  appendReadScopeWhere,
  sameSalesOwner,
  salesOwnerMismatch,
  NON_DRAFT_READER_ROLES,
  SELECT_QUOTATION,
};