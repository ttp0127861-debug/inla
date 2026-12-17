const { query } = require("inla-s-db");
const { fail } = require("../lib/http");
const { hasActiveSalesRelation } = require("./references");

const QUOTATION_LIST_CUSTOMER_NAME_JOINS = `
  LEFT JOIN customers c ON c.id = q.customer_id
  LEFT JOIN quotation_customer_snapshot qci ON qci.id = q.customer_snapshot_id
`;

const QUOTATION_LIST_CUSTOMER_NAME_SQL = `COALESCE(c.name, qci.name) AS customer_name`;

const QUOTATION_HEADER_JOINS = `
  ${QUOTATION_LIST_CUSTOMER_NAME_JOINS}
  LEFT JOIN customer_contacts cc ON cc.id = q.contact_id
  LEFT JOIN quotation_contact_snapshot qco ON qco.id = q.contact_snapshot_id
`;

const QUOTATION_HEADER_DISPLAY_COLUMNS = `
  COALESCE(c.code, qci.code) AS customer_code,
  COALESCE(c.name, qci.name) AS customer_name,
  COALESCE(c.customer_type::text, qci.customer_type::text) AS customer_type,
  COALESCE(c.status, qci.status) AS customer_status,
  COALESCE(cc.full_name, qco.full_name) AS contact_full_name,
  COALESCE(cc.status, qco.status) AS contact_status
`;

function captureUsername(username) {
  if (username == null) return null;
  const trimmed = String(username).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 256);
}

/**
 * Chụp snapshot khách/liên hệ và chuyển báo giá khỏi `draft` trong CÙNG một câu UPDATE.
 * CHECK `quotations_draft_live_pair_chk` (không deferrable) chỉ cho: draft + id sống + snapshot NULL,
 * hoặc khác draft + id NULL + snapshot có. Đổi trạng thái ở câu riêng sẽ để dòng ở trạng thái lai
 * (draft + snapshot) giữa hai câu → lỗi 23514. Trả 0 dòng khi báo giá không còn là nháp.
 */
function captureHeaderSnapshotsTxn(txn, quotationId, customerId, contactId, capturedBy, toStatus, cancelledBy = null) {
  // `toStatus = 'cancelled'` (Sales hủy nháp gửi lại): CHECK của `cancelled` đòi `cancelled_at` + `cancelled_by`
  // ngay trong câu UPDATE này.
  return txn.query(
    `WITH cust_snap AS (
       INSERT INTO quotation_customer_snapshot (
         source_customer_id, code, customer_type, name, short_name, tax_id, phone, email,
         address_line, province, website, notes, status, created_at, created_by, captured_by
       )
       SELECT id, code, customer_type, name, short_name, tax_id, phone, email,
         address_line, province, website, notes, status, created_at, created_by, $4
       FROM customers WHERE id = $2
       RETURNING id
     ),
     cont_snap AS (
       INSERT INTO quotation_contact_snapshot (
         source_contact_id, source_customer_id, full_name, job_title, department, email, phone,
         notes, is_primary, status, created_at, created_by, captured_by
       )
       SELECT id, customer_id, full_name, job_title, department, email, phone,
         notes, is_primary, status, created_at, created_by, $4
       FROM customer_contacts WHERE id = $3 AND customer_id = $2
       RETURNING id
     ),
     snap AS (
       UPDATE quotations q SET
         workflow_status = $5::workflow_status_enum,
         customer_snapshot_id = cust_snap.id,
         contact_snapshot_id = cont_snap.id,
         customer_id = NULL,
         contact_id = NULL,
         cancelled_at = CASE WHEN $5::workflow_status_enum = 'cancelled'::workflow_status_enum THEN now() ELSE q.cancelled_at END,
         cancelled_by = CASE WHEN $5::workflow_status_enum = 'cancelled'::workflow_status_enum THEN $6::text ELSE q.cancelled_by END
       FROM cust_snap, cont_snap
       WHERE q.quotation_code = $1 AND q.workflow_status = 'draft'::workflow_status_enum
       RETURNING q.quotation_code
     )
     SELECT quotation_code FROM snap`,
    [quotationId, customerId, contactId, capturedBy, toStatus, cancelledBy]
  );
}

async function loadSnapshotSourceIds(row) {
  let customerId = row.customer_id;
  let contactId = row.contact_id;
  if (!customerId && row.customer_snapshot_id) {
    const custSnap = await query(
      `SELECT source_customer_id FROM quotation_customer_snapshot WHERE id = $1`,
      [row.customer_snapshot_id]
    );
    customerId = custSnap.rows[0]?.source_customer_id ?? null;
  }
  if (!contactId && row.contact_snapshot_id) {
    const contSnap = await query(
      `SELECT source_contact_id FROM quotation_contact_snapshot WHERE id = $1`,
      [row.contact_snapshot_id]
    );
    contactId = contSnap.rows[0]?.source_contact_id ?? null;
  }
  return { customerId, contactId };
}

async function assertLivingCustomerAndContact(customerId, contactId) {
  if (!customerId || !contactId) {
    return fail(400, "VALIDATION_ERROR", "Customer or contact no longer exists.");
  }
  const [cust, cont] = await Promise.all([
    query(`SELECT id FROM customers WHERE id = $1`, [customerId]),
    query(
      `SELECT id FROM customer_contacts WHERE id = $1 AND customer_id = $2`,
      [contactId, customerId]
    ),
  ]);
  if (!cust.rows[0] || !cont.rows[0]) {
    return fail(400, "VALIDATION_ERROR", "Customer or contact no longer exists.");
  }
  return null;
}

async function resolveLivingIdsForResubmit(row) {
  const { customerId, contactId } = await loadSnapshotSourceIds(row);
  const err = await assertLivingCustomerAndContact(customerId, contactId);
  if (err) return err;
  return { customerId, contactId };
}

/**
 * Clone (2026-12-17): the living customer / contact must still exist AND the Sales owner of the source must still have an
 * active relation with the customer; either failure is 409 (unlike re-submit, which answers 400).
 */
async function resolveLivingIdsForClone(row) {
  const { customerId, contactId } = await loadSnapshotSourceIds(row);
  const err = await assertLivingCustomerAndContact(customerId, contactId);
  if (err) return fail(409, "CONFLICT", "Customer or contact no longer exists.");
  if (!(await hasActiveSalesRelation(customerId, row.sales_owner_username))) {
    return fail(409, "CONFLICT", "The Sales owner is no longer assigned to this customer.");
  }
  return { customerId, contactId };
}

module.exports = {
  QUOTATION_LIST_CUSTOMER_NAME_JOINS,
  QUOTATION_LIST_CUSTOMER_NAME_SQL,
  QUOTATION_HEADER_JOINS,
  QUOTATION_HEADER_DISPLAY_COLUMNS,
  captureUsername,
  captureHeaderSnapshotsTxn,
  loadSnapshotSourceIds,
  assertLivingCustomerAndContact,
  resolveLivingIdsForResubmit,
  resolveLivingIdsForClone,
};