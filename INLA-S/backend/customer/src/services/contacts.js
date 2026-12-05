const { query, runWithRequestContext } = require("inla-s-db");
const { createdByFromEvent } = require("../lib/actor");
const { mapContact, mapContactSnapshot } = require("./mappers");

function conflict(message) {
  const error = new Error(message);
  error.name = "ConflictError";
  return error;
}

function validation(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

async function customerHasPrimaryContact(customerId, excludeContactId) {
  const result = await query(
    `SELECT 1 FROM customer_contacts
     WHERE customer_id = $1 AND is_primary = true AND status = 1 AND id <> $2
     LIMIT 1`,
    [customerId, excludeContactId]
  );
  return result.rows.length > 0;
}

async function contactUsedByDraftQuotation(contactId) {
  const result = await query(
    `SELECT 1 FROM quotations WHERE contact_id = $1 AND workflow_status = 'draft' LIMIT 1`,
    [contactId]
  );
  return result.rows.length > 0;
}

async function listContacts(customerId, pagination, { status } = {}) {
  const params = [customerId];
  let where = "customer_id = $1";
  if (status !== undefined) {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }
  const countResult = await query(
    `SELECT count(*)::int AS total FROM customer_contacts WHERE ${where}`,
    params
  );
  const result = await query(
    `SELECT * FROM customer_contacts
     WHERE ${where}
     ORDER BY is_primary DESC, full_name ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pagination.pageSize, pagination.offset]
  );
  return {
    contacts: result.rows.map(mapContact),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total: countResult.rows[0].total,
  };
}

async function getContact(customerId, contactId) {
  const result = await query(
    `SELECT * FROM customer_contacts WHERE customer_id = $1 AND id = $2`,
    [customerId, contactId]
  );
  return result.rows[0] ? mapContact(result.rows[0]) : null;
}

async function listContactHistory(customerId, contactId, pagination) {
  const contact = await getContact(customerId, contactId);
  if (!contact) return null;

  const countResult = await query(
    `SELECT count(*)::int AS total FROM customer_contacts_snapshot WHERE contact_id = $1`,
    [contactId]
  );
  const result = await query(
    `SELECT * FROM customer_contacts_snapshot
     WHERE contact_id = $1
     ORDER BY version DESC
     LIMIT $2 OFFSET $3`,
    [contactId, pagination.pageSize, pagination.offset]
  );
  return {
    snapshots: result.rows.map(mapContactSnapshot),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total: countResult.rows[0].total,
  };
}

async function createContact(event, customerId, data) {
  const createdBy = createdByFromEvent(event);
  const results = await runWithRequestContext(event, (txn) => {
    const statements = [];
    if (data.isPrimary) {
      statements.push(
        txn.query(
          `UPDATE customer_contacts SET is_primary = false
           WHERE customer_id = $1 AND is_primary = true AND status = 1`,
          [customerId]
        )
      );
    }
    statements.push(
      txn.query(
        `INSERT INTO customer_contacts (
           customer_id, full_name, job_title, department, email, phone, notes, is_primary, status, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9)
         RETURNING *`,
        [
          customerId,
          data.fullName,
          data.jobTitle,
          data.department,
          data.email,
          data.phone,
          data.notes,
          data.isPrimary,
          createdBy,
        ]
      )
    );
    return statements;
  });
  const last = results[results.length - 1];
  return mapContact(last.rows[0]);
}

async function updateContact(event, customerId, contactId, data, existing) {
  const targetCustomerId = data.customerId ?? customerId;
  const nextIsPrimary = data.isPrimary !== undefined ? data.isPrimary : existing.isPrimary;
  const nextStatus = existing.status;

  if (nextIsPrimary && nextStatus === 0) {
    throw validation("A deactivated contact cannot be primary.");
  }

  if (data.customerId !== undefined && data.customerId !== customerId) {
    if (await contactUsedByDraftQuotation(contactId)) {
      throw conflict(
        "Contact is used by a draft quotation; remove or change it on the draft before moving."
      );
    }
    const staysPrimary = existing.isPrimary && data.isPrimary !== false;
    if (
      staysPrimary &&
      data.isPrimary !== true &&
      (await customerHasPrimaryContact(data.customerId, contactId))
    ) {
      throw conflict("Target customer already has a primary contact.");
    }
  }

  const results = await runWithRequestContext(event, (txn) => {
    const statements = [];
    if (data.isPrimary === true) {
      statements.push(
        txn.query(
          `UPDATE customer_contacts SET is_primary = false
           WHERE customer_id = $1 AND id <> $2 AND is_primary = true AND status = 1
             AND EXISTS (SELECT 1 FROM customer_contacts WHERE id = $2 AND customer_id = $3)`,
          [targetCustomerId, contactId, customerId]
        )
      );
    }

    const sets = [];
    const params = [customerId, contactId];
    const fields = [
      ["fullName", "full_name"],
      ["jobTitle", "job_title"],
      ["department", "department"],
      ["email", "email"],
      ["phone", "phone"],
      ["notes", "notes"],
      ["isPrimary", "is_primary"],
      ["customerId", "customer_id"],
    ];
    for (const [key, column] of fields) {
      if (data[key] !== undefined) {
        params.push(data[key]);
        sets.push(`${column} = $${params.length}`);
      }
    }
    if (sets.length === 0) {
      throw validation("Invalid body.");
    }

    statements.push(
      txn.query(
        `UPDATE customer_contacts SET ${sets.join(", ")}
         WHERE customer_id = $1 AND id = $2
         RETURNING *`,
        params
      )
    );
    return statements;
  });
  const last = results[results.length - 1];
  if (!last.rows[0]) return null;
  return mapContact(last.rows[0]);
}

async function deactivateContact(event, customerId, contactId) {
  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE customer_contacts
       SET status = 0
       WHERE customer_id = $1 AND id = $2
       RETURNING *`,
      [customerId, contactId]
    ),
  ]);
  if (!results[0].rows[0]) return null;
  return mapContact(results[0].rows[0]);
}

module.exports = {
  listContacts,
  getContact,
  listContactHistory,
  createContact,
  updateContact,
  deactivateContact,
};