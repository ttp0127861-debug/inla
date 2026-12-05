const { query, runWithRequestContext } = require("inla-s-db");
const { getPrincipal, isAdmin } = require("../middleware/auth");
const { createdByFromEvent } = require("../lib/actor");
const { mapCustomer } = require("./mappers");
const { phoneSearchPatterns, escapeLike } = require("./validation");

const CUSTOMER_INSERT_COLUMNS = `
  customer_type, name, short_name, tax_id, phone, email,
  address_line, province, website, notes, created_by
`;

function customerInsertParams(data, createdBy) {
  return [
    data.customerType,
    data.name,
    data.shortName,
    data.taxId,
    data.phone,
    data.email,
    data.addressLine,
    data.province,
    data.website,
    data.notes,
    createdBy,
  ];
}

function buildContactValuesClause(contacts, params) {
  const rows = [];
  for (const contact of contacts) {
    const start = params.length + 1;
    params.push(
      contact.fullName,
      contact.jobTitle,
      contact.department,
      contact.email,
      contact.phone,
      contact.notes,
      contact.isPrimary
    );
    rows.push(
      `($${start}::varchar(256), $${start + 1}, $${start + 2}, $${start + 3}, $${start + 4}::varchar(16), $${start + 5}, $${start + 6}::boolean)`
    );
  }
  return rows.join(", ");
}

function buildCreateCustomerQuery(data, createdBy, role, username) {
  const params = customerInsertParams(data, createdBy);
  let salesUsernameIdx = null;
  if (role === "SALES") {
    params.push(username);
    salesUsernameIdx = params.length;
  }

  let sql = `WITH ins AS (
    INSERT INTO customers (${CUSTOMER_INSERT_COLUMNS})
    VALUES ($1::customer_type_enum, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING *
  )`;

  if (role === "SALES") {
    sql += `,
    rel AS (
      INSERT INTO customer_sales_relations (customer_id, sales_username, created_by)
      SELECT id, $${salesUsernameIdx}, $11 FROM ins
    )`;
  }

  if (data.contacts.length > 0) {
    const valueRows = buildContactValuesClause(data.contacts, params);
    params.push(createdBy);
    const createdByIdx = params.length;
    sql += `,
    contact_rows AS (
      INSERT INTO customer_contacts (
        customer_id, full_name, job_title, department, email, phone, notes, is_primary, status, created_by
      )
      SELECT
        ins.id,
        v.full_name,
        v.job_title,
        v.department,
        v.email,
        v.phone,
        v.notes,
        v.is_primary,
        1,
        $${createdByIdx}
      FROM ins
      CROSS JOIN (VALUES ${valueRows}) AS v(
        full_name, job_title, department, email, phone, notes, is_primary
      )
    )`;
  }

  sql += ` SELECT * FROM ins`;
  return { sql, params };
}

async function createCustomer(event, data) {
  const createdBy = createdByFromEvent(event);
  const { username, role } = getPrincipal(event);
  const { sql, params } = buildCreateCustomerQuery(data, createdBy, role, username);
  const results = await runWithRequestContext(event, (txn) => [txn.query(sql, params)]);
  return mapCustomer(results[0].rows[0]);
}

async function listCustomers(event, filters, pagination) {
  const params = [];
  const where = ["1=1"];

  if (!isAdmin(event)) {
    params.push(getPrincipal(event).username);
    where.push(
      `EXISTS (
         SELECT 1 FROM customer_sales_relations r
         WHERE r.customer_id = c.id AND r.sales_username = $${params.length} AND r.status = 'active'
       )`
    );
  }

  if (filters.customerType) {
    params.push(filters.customerType);
    where.push(`c.customer_type = $${params.length}::customer_type_enum`);
  }
  if (filters.status !== null && filters.status !== undefined) {
    params.push(filters.status);
    where.push(`c.status = $${params.length}`);
  }
  if (filters.province) {
    params.push(filters.province);
    where.push(`c.province = $${params.length}`);
  }
  if (filters.hasPrimaryContact) {
    where.push(
      `EXISTS (
         SELECT 1 FROM customer_contacts cc
         WHERE cc.customer_id = c.id AND cc.is_primary = true AND cc.status = 1
       )`
    );
  }
  if (filters.q) {
    const textIdx = params.length + 1;
    params.push(`%${escapeLike(filters.q)}%`);
    const parts = [
      `c.name ILIKE $${textIdx} ESCAPE '\\'`,
      `c.code ILIKE $${textIdx} ESCAPE '\\'`,
      `c.tax_id ILIKE $${textIdx} ESCAPE '\\'`,
      `c.email ILIKE $${textIdx} ESCAPE '\\'`,
    ];
    for (const pattern of phoneSearchPatterns(filters.q)) {
      params.push(pattern);
      parts.push(`c.phone ILIKE $${params.length} ESCAPE '\\'`);
    }
    where.push(`(${parts.join(" OR ")})`);
  }

  const whereSql = where.join(" AND ");
  const countResult = await query(`SELECT count(*)::int AS total FROM customers c WHERE ${whereSql}`, params);
  const total = countResult.rows[0].total;

  params.push(pagination.pageSize);
  const limitIdx = params.length;
  params.push(pagination.offset);
  const offsetIdx = params.length;

  const rows = await query(
    `SELECT c.* FROM customers c
     WHERE ${whereSql}
     ORDER BY c.created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );

  return {
    customers: rows.rows.map(mapCustomer),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total,
  };
}

async function updateCustomer(event, customerId, data) {
  const sets = [];
  const params = [];

  const fields = [
    ["customerType", "customer_type", "customer_type_enum"],
    ["name", "name", null],
    ["shortName", "short_name", null],
    ["taxId", "tax_id", null],
    ["phone", "phone", null],
    ["email", "email", null],
    ["addressLine", "address_line", null],
    ["province", "province", null],
    ["website", "website", null],
    ["notes", "notes", null],
  ];

  for (const [key, column, enumType] of fields) {
    if (data[key] !== undefined) {
      params.push(data[key]);
      const cast = enumType ? `::${enumType}` : "";
      sets.push(`${column} = $${params.length}${cast}`);
    }
  }

  params.push(customerId);

  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE customers SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
      params
    ),
  ]);
  return mapCustomer(results[0].rows[0]);
}

async function setCustomerStatus(event, customerId, status) {
  const results = await runWithRequestContext(event, (txn) => [
    txn.query(`UPDATE customers SET status = $1 WHERE id = $2 RETURNING *`, [status, customerId]),
  ]);
  return mapCustomer(results[0].rows[0]);
}

module.exports = { createCustomer, listCustomers, updateCustomer, setCustomerStatus };