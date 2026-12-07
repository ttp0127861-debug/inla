const { query } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");

const ACTIVE_STATUS = 1;

async function hasActiveSalesRelation(customerId, salesUsername) {
  const result = await query(
    `SELECT 1 FROM customer_sales_relations
     WHERE customer_id = $1 AND sales_username = $2 AND status = 'active'`,
    [customerId, salesUsername]
  );
  return result.rows.length > 0;
}

async function loadCustomerById(customerId) {
  const result = await query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
  return result.rows[0] || null;
}

async function loadContactForCustomer(contactId, customerId) {
  if (!contactId) return null;
  const result = await query(`SELECT * FROM customer_contacts WHERE id = $1`, [contactId]);
  const row = result.rows[0];
  if (!row || row.customer_id !== customerId) return null;
  return row;
}

async function hasPrimaryActiveContact(customerId) {
  const result = await query(
    `SELECT 1 FROM customer_contacts
     WHERE customer_id = $1 AND is_primary = true AND status = $2
     LIMIT 1`,
    [customerId, ACTIVE_STATUS]
  );
  return result.rows.length > 0;
}

/**
 * Quan hệ Sales–khách không còn hiệu lực (chưa từng gán hoặc ADMIN đã gỡ). Mã riêng để frontend báo đúng tình huống;
 * message giữ nguyên câu cũ cho client đang so message.
 */
function customerNotAssigned() {
  return fail(400, "CUSTOMER_NOT_ASSIGNED", "Customer not found or not assigned to you.");
}

function isActiveNumericStatus(status) {
  return Number(status) === ACTIVE_STATUS;
}

async function validateCustomerContactEligibility(customerId, contactId) {
  const customer = await loadCustomerById(customerId);
  if (!customer) return fail(400, "VALIDATION_ERROR", "Customer not found.");
  if (!isActiveNumericStatus(customer.status)) {
    return fail(400, "VALIDATION_ERROR", "Customer must be active.");
  }
  if (!(await hasPrimaryActiveContact(customerId))) {
    return fail(400, "VALIDATION_ERROR", "Customer must have an active primary contact.");
  }
  if (contactId) {
    const contact = await loadContactForCustomer(contactId, customerId);
    if (!contact) {
      return fail(400, "VALIDATION_ERROR", "Contact not found for this customer.");
    }
    if (!isActiveNumericStatus(contact.status)) {
      return fail(400, "VALIDATION_ERROR", "Contact must be active.");
    }
  }
  return null;
}

async function assertCustomerAndContactForSales(event, customerId, contactId) {
  const customer = await loadCustomerById(customerId);
  if (!customer) {
    return { response: fail(400, "VALIDATION_ERROR", "Customer not found.") };
  }
  const { username } = getPrincipal(event);
  const allowed = await hasActiveSalesRelation(customer.id, username);
  if (!allowed) {
    return { response: customerNotAssigned() };
  }
  const eligibility = await validateCustomerContactEligibility(customerId, contactId);
  if (eligibility) return { response: eligibility };
  return { customer };
}

async function validateSubmitCustomerContact(customerId, contactId) {
  return validateCustomerContactEligibility(customerId, contactId);
}

module.exports = {
  assertCustomerAndContactForSales,
  validateSubmitCustomerContact,
  loadCustomerById,
  loadContactForCustomer,
  hasActiveSalesRelation,
  hasPrimaryActiveContact,
  customerNotAssigned,
};