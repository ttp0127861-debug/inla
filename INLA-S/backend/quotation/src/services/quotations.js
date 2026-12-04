const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal, claimsOf, isSales, isAdmin } = require("../middleware/auth");
const { hasActiveSalesRelation } = require("./references");
const { mapQuotation, mapQuotationTableRow } = require("./mappers");
const { SELECT_QUOTATION, fetchQuotationRow, appendReadScopeWhere } = require("./access");
const { assertCustomerAndContactForSales } = require("./references");
const {
  SALES_DATA_COPY_COLUMN_LIST,
  salesDataCopySelectList,
} = require("./sqlHelpers");
const {
  captureUsername,
  resolveLivingIdsForResubmit,
  resolveLivingIdsForClone,
  QUOTATION_HEADER_JOINS,
  QUOTATION_LIST_CUSTOMER_NAME_JOINS,
  QUOTATION_LIST_CUSTOMER_NAME_SQL,
} = require("./headerImages");
const { copyLineItemsInsertSql, resubmitCopyLineItemsSql } = require("./lineItems");
const { assertDraftQuotationEditable } = require("../lib/workflowLocks");
const { lineChildInsertCtes } = require("./cycles");
const { buildQuotationDetail } = require("./aggregate");
const {
  lineHeaderInsertSql,
  lineHeaderInsertParams,
  lineHeaderUpdateSql,
  lineSalesUpsertSql,
  lineSalesUpsertParams,
  lineDeleteStatements,
} = require("./lineItemBm02");
const { quotationCode } = require("../lib/quotationKey");
const { salesAttachmentSyncStatements } = require("./attachments");
const { listOrderBySql } = require("./quotationListOrder");

function buildListQuotationsQuery(event, filters, pagination) {
  const params = [];
  const where = ["1=1"];
  appendReadScopeWhere(event, where, params);

  if (filters.workflowStatus) {
    params.push(filters.workflowStatus);
    where.push(`q.workflow_status = $${params.length}::workflow_status_enum`);
  }
  if (filters.businessOutcome) {
    params.push(filters.businessOutcome);
    where.push(`q.business_outcome = $${params.length}::business_outcome_enum`);
  }
  if (filters.q) {
    params.push(`%${filters.q}%`);
    const idx = params.length;
    where.push(
      `(q.quotation_code ILIKE $${idx} OR COALESCE(c.name, qci.name) ILIKE $${idx})`
    );
  }

  const whereSql = where.join(" AND ");
  const listJoins = QUOTATION_LIST_CUSTOMER_NAME_JOINS;
  const countSql = `SELECT count(*)::int AS total
     FROM quotations q
     ${listJoins}
     WHERE ${whereSql}`;
  const countParams = params.slice();
  const listParams = params.slice();
  listParams.push(pagination.pageSize);
  const limitIdx = listParams.length;
  listParams.push(pagination.offset);
  const offsetIdx = listParams.length;
  const listSql = `SELECT q.*, ${QUOTATION_LIST_CUSTOMER_NAME_SQL}
     FROM quotations q
     ${listJoins}
     WHERE ${whereSql}
     ORDER BY ${listOrderBySql(getPrincipal(event).role)}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`;
  return { countSql, countParams, listSql, listParams };
}

async function listQuotations(event, filters, pagination) {
  const built = buildListQuotationsQuery(event, filters, pagination);
  const countResult = await query(built.countSql, built.countParams);
  const rows = await query(built.listSql, built.listParams);

  return {
    quotations: rows.rows.map(mapQuotationTableRow),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total: countResult.rows[0].total,
  };
}

async function listQuotationsForCustomer(event, customerCode, pagination) {
  const customer = await query(`SELECT id FROM customers WHERE code = $1`, [customerCode]);
  if (!customer.rows[0]) return fail(404, "NOT_FOUND", "Customer not found.");
  const customerId = customer.rows[0].id;

  if (isSales(event) && !isAdmin(event)) {
    const allowed = await hasActiveSalesRelation(customerId, getPrincipal(event).username);
    if (!allowed) return fail(404, "NOT_FOUND", "Customer not found.");
  }

  const params = [customerId];
  const where = [`q.customer_id = $1`];
  appendReadScopeWhere(event, where, params);

  const whereSql = where.join(" AND ");
  const countResult = await query(
    `SELECT count(*)::int AS total FROM quotations q WHERE ${whereSql}`,
    params
  );
  params.push(pagination.pageSize);
  const limitIdx = params.length;
  params.push(pagination.offset);
  const offsetIdx = params.length;
  const rows = await query(
    `${SELECT_QUOTATION} WHERE ${whereSql} ORDER BY q.created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );
  return {
    quotations: rows.rows.map(mapQuotation),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total: countResult.rows[0].total,
  };
}

const DRAFT_HEADER_COLUMNS = [
  ["printingDescription", "printing_description"],
  ["deliveryLocation", "delivery_location"],
  ["desiredDeliveryTime", "desired_delivery_time"],
  ["salesNote", "sales_note"],
  ["additionalRequirements", "additional_requirements"],
];

function draftHeaderUpsert(txn, row, header) {
  const cols = DRAFT_HEADER_COLUMNS.filter(([k]) => header?.[k] !== undefined);
  if (!cols.length) return null;
  const list = cols.map(([, c]) => c).join(", ");
  const ph = cols.map((_, i) => `$${i + 3}`).join(", ");
  const sets = cols.map(([, c]) => `${c} = EXCLUDED.${c}`).join(", ");
  return txn.query(
    `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code, ${list})
     VALUES ($1, $2, ${ph})
     ON CONFLICT (workflow_cycle_id) DO UPDATE SET ${sets}, updated_at = now()`,
    [row.current_cycle_id, quotationCode(row), ...cols.map(([k]) => header[k])]
  );
}

async function updateDraftQuotation(event, row, data) {
  const cycle = await query(`SELECT submitted_at FROM workflow_cycles WHERE id = $1`, [row.current_cycle_id]);
  const lock = assertDraftQuotationEditable(row.workflow_status, cycle.rows[0]?.submitted_at);
  if (lock) return lock;

  const check = await assertCustomerAndContactForSales(event, data.customerId, data.contactId);
  if (check.response) return check.response;

  const code = quotationCode(row);
  const existing = await query(`SELECT line_number FROM quotation_line_items WHERE quotation_code = $1`, [code]);
  const dbNumbers = new Set(existing.rows.map((r) => Number(r.line_number)));
  const bodyNumbers = new Set(data.lineItems.map((l) => l.lineNumber));
  const toDelete = [...dbNumbers].filter((n) => !bodyNumbers.has(n));
  const existingAtt = await query(
    `SELECT * FROM quotation_attachments WHERE quotation_code = $1 AND section = 'sales'::attachment_section_enum`,
    [code]
  );
  const attByLine = new Map();
  for (const r of existingAtt.rows) {
    const n = Number(r.line_number);
    if (!attByLine.has(n)) attByLine.set(n, []);
    attByLine.get(n).push(r);
  }
  const { username } = getPrincipal(event);

  const results = await runWithRequestContext(event, (txn) => {
    const stmts = [
      txn.query(
        `UPDATE quotations SET customer_id = $1, contact_id = $2,
           customer_code = c.code, customer_name = c.name, contact_full_name = cc.full_name
         FROM customers c, customer_contacts cc
         WHERE c.id = $1 AND cc.id = $2
           AND quotations.quotation_code = $3
           AND quotations.workflow_status = 'draft'::workflow_status_enum
         RETURNING quotations.quotation_code`,
        [data.customerId, data.contactId, code]
      ),
    ];
    const headerStmt = draftHeaderUpsert(txn, row, data.header);
    if (headerStmt) stmts.push(headerStmt);

    for (const n of toDelete) {
      stmts.push(
        txn.query(`DELETE FROM quotation_attachments WHERE quotation_code = $1 AND line_number = $2`, [code, n]),
        ...lineDeleteStatements(txn, code, n)
      );
    }
    for (const line of data.lineItems) {
      const flat = { lineNumber: line.lineNumber, ...line.header, ...(line.includesSalesDetail ? line.sales : {}) };
      const headerSql = dbNumbers.has(line.lineNumber) ? lineHeaderUpdateSql() : lineHeaderInsertSql();
      stmts.push(txn.query(headerSql, lineHeaderInsertParams(code, flat)));
      if (line.includesSalesDetail) {
        stmts.push(txn.query(lineSalesUpsertSql(), lineSalesUpsertParams(code, flat)));
      }
    }
    for (const line of data.lineItems) {
      stmts.push(
        ...salesAttachmentSyncStatements(txn, {
          code,
          lineNumber: line.lineNumber,
          desired: line.attachments,
          existingRows: dbNumbers.has(line.lineNumber) ? attByLine.get(line.lineNumber) || [] : [],
          username,
        })
      );
    }
    return stmts;
  });

  if (!results?.[0]?.rows?.length) {
    return fail(409, "CONFLICT", "Only draft quotations can be updated.");
  }
  return buildQuotationDetail(await fetchQuotationRow(code));
}

const CLIENT_REQUEST_ID_INDEX = "quotations_client_request_id_key";

/** Nháp đã tạo với `clientRequestId` này: của chính người gọi → trả lại; của người khác → 409. */
async function draftForClientRequest(clientRequestId, username) {
  const res = await query(
    `SELECT quotation_code, sales_owner_username FROM quotations WHERE client_request_id = $1`,
    [clientRequestId]
  );
  const row = res.rows[0];
  if (!row) return null;
  if (String(row.sales_owner_username).toLowerCase() !== String(username).toLowerCase()) {
    return fail(409, "CONFLICT", "clientRequestId is already used.");
  }
  return buildQuotationDetail(await fetchQuotationRow(row.quotation_code));
}

async function createDraftQuotation(event, data) {
  const check = await assertCustomerAndContactForSales(event, data.customerId, data.contactId);
  if (check.response) return check.response;

  const { username } = getPrincipal(event);
  const clientRequestId = data.clientRequestId ?? null;
  if (clientRequestId) {
    const replay = await draftForClientRequest(clientRequestId, username);
    if (replay) return replay;
  }
  try {
    return await insertDraftQuotation(event, data, username, clientRequestId);
  } catch (error) {
    // Hai POST cùng UUID chạy song song: index unique chặn bản sau → trả nháp của bản trước.
    if (clientRequestId && error?.code === "23505" && error?.constraint === CLIENT_REQUEST_ID_INDEX) {
      const replay = await draftForClientRequest(clientRequestId, username);
      if (replay) return replay;
    }
    throw error;
  }
}

async function insertDraftQuotation(event, data, username, clientRequestId) {
  const userId = claimsOf(event)?.sub ?? "";
  const codeRes = await query(`SELECT public.next_quotation_code($1, $2) AS code`, [username, userId]);
  const code = codeRes.rows[0].code;
  const cycleSelect = `SELECT id, quotation_code FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`;

  await runWithRequestContext(event, (txn) => {
    const stmts = [
      txn.query(
        `INSERT INTO quotations (
           quotation_code, sales_owner_username, customer_id, contact_id, created_by,
           customer_code, customer_name, contact_full_name, client_request_id
         )
         SELECT $1, $2, $3, $4, $2, c.code, c.name, cc.full_name, $5
         FROM customers c, customer_contacts cc
         WHERE c.id = $3 AND cc.id = $4`,
        [code, username, data.customerId, data.contactId, clientRequestId]
      ),
      txn.query(
        `INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type) VALUES ($1, 1, 'new')`,
        [code]
      ),
      txn.query(
        `UPDATE quotations SET current_cycle_id =
           (SELECT id FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1)
         WHERE quotation_code = $1`,
        [code]
      ),
      txn.query(
        `INSERT INTO quotation_sales_data (
           workflow_cycle_id, quotation_code, printing_description, delivery_location,
           desired_delivery_time, sales_note, additional_requirements
         )
         SELECT id, quotation_code, $2, $3, $4, $5, $6 FROM workflow_cycles
         WHERE quotation_code = $1 AND cycle_number = 1`,
        [code, ...DRAFT_HEADER_COLUMNS.map(([k]) => data.header?.[k] ?? null)]
      ),
    ];
    for (const table of [
      "quotation_development_minutes",
      "quotation_executor_intake",
      "quotation_executor_consolidation",
    ]) {
      stmts.push(
        txn.query(`INSERT INTO ${table} (workflow_cycle_id, quotation_code) ${cycleSelect}`, [code])
      );
    }
    for (const line of data.lineItems) {
      const flat = { lineNumber: line.lineNumber, ...line.header, ...(line.includesSalesDetail ? line.sales : {}) };
      stmts.push(txn.query(lineHeaderInsertSql(), lineHeaderInsertParams(code, flat)));
      // Tạo mới: luôn có row sales (rỗng nếu includesSalesDetail = false).
      stmts.push(txn.query(lineSalesUpsertSql(), lineSalesUpsertParams(code, flat)));
    }
    for (const line of data.lineItems) {
      stmts.push(
        ...salesAttachmentSyncStatements(txn, {
          code,
          lineNumber: line.lineNumber,
          desired: line.attachments,
          existingRows: [],
          username,
        })
      );
    }
    return stmts;
  });

  return buildQuotationDetail(await fetchQuotationRow(code));
}

async function cancelQuotation(event, row) {
  if (row.workflow_status === "cancelled") {
    return fail(409, "CONFLICT", "Quotation is already cancelled.");
  }
  const cancelledBy = captureUsername(getPrincipal(event).username);
  const fromStatus = row.workflow_status;
  const { role } = getPrincipal(event);

  await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotations SET workflow_status = 'cancelled'::workflow_status_enum,
         cancelled_at = now(), cancelled_by = $1
       WHERE quotation_code = $2 AND workflow_status <> 'cancelled'::workflow_status_enum RETURNING quotation_code`,
      [cancelledBy, quotationCode(row)]
    ),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       ) VALUES ($1, $2, $3::workflow_status_enum, 'cancelled'::workflow_status_enum,
         'cancel'::workflow_action_type_enum, $4, $5)`,
      [quotationCode(row), row.current_cycle_id, fromStatus, cancelledBy, role]
    ),
  ]);

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

async function prepareResubmit(event, row) {
  const allowed =
    row.workflow_status === "rejected" ||
    (row.workflow_status === "approved" && row.business_outcome === "lost");
  if (!allowed) {
    return fail(409, "CONFLICT", "Re-submit is only allowed from rejected or lost outcome.");
  }

  const living = await resolveLivingIdsForResubmit(row);
  if (living.statusCode) return living;
  const { customerId, contactId } = living;

  const cycleNumber = await query(
    `SELECT COALESCE(max(cycle_number), 0) + 1 AS n FROM workflow_cycles WHERE quotation_code = $1`,
    [quotationCode(row)]
  );

  const { username, role } = getPrincipal(event);
  const prevCycleId = row.current_cycle_id;
  const fromStatus = row.workflow_status;

  await runWithRequestContext(event, (txn) => [
    txn.query(
      `WITH new_cyc AS (
         INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type)
         VALUES ($1, $2, 're_submit') RETURNING id
       ),
       upd AS (
         UPDATE quotations q SET workflow_status = 'draft'::workflow_status_enum,
           current_cycle_id = new_cyc.id,
           customer_id = $7,
           contact_id = $8,
           customer_snapshot_id = NULL,
           contact_snapshot_id = NULL
         FROM new_cyc WHERE q.quotation_code = $1
         RETURNING new_cyc.id AS cycle_id, q.quotation_code
       ),
       ins_sales AS (
         INSERT INTO quotation_sales_data (
           workflow_cycle_id, quotation_code, ${SALES_DATA_COPY_COLUMN_LIST}
         )
         SELECT upd.cycle_id, upd.quotation_code, ${salesDataCopySelectList("s")}
         FROM upd
         JOIN quotation_sales_data s ON s.workflow_cycle_id = $4
       ),
       ${resubmitCopyLineItemsSql().trim()},
       ${lineChildInsertCtes()},
       ins_minutes AS (
         INSERT INTO quotation_development_minutes (workflow_cycle_id, quotation_code)
         SELECT cycle_id, quotation_code FROM upd
       ),
       ins_intake AS (
         INSERT INTO quotation_executor_intake (workflow_cycle_id, quotation_code)
         SELECT cycle_id, quotation_code FROM upd
       ),
       ins_cons AS (
         INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code)
         SELECT cycle_id, quotation_code FROM upd
       ),
       evt AS (
         INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         )
         SELECT upd.quotation_code, upd.cycle_id, $5::workflow_status_enum, 'draft'::workflow_status_enum,
           'resubmit_open'::workflow_action_type_enum, $3, $6
         FROM upd
       )
       SELECT cycle_id FROM upd`,
      [
        quotationCode(row),
        cycleNumber.rows[0].n,
        username,
        prevCycleId,
        fromStatus,
        role,
        customerId,
        contactId,
      ]
    ),
  ]);

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

async function cloneQuotation(event, sourceRow, { copyAttachmentIds }) {
  if (sourceRow.workflow_status === "draft") {
    return fail(409, "CONFLICT", "Cannot clone a draft quotation.");
  }

  const living = await resolveLivingIdsForClone(sourceRow);
  if (living.statusCode) return living;
  const { customerId, contactId } = living;

  const { username, role } = getPrincipal(event);
  const createdBy = captureUsername(username);
  const sourceCycleId = sourceRow.current_cycle_id;

  // TODO(attachment-clone): redesign copy after quotation_attachments drop cycle_id + per-line storage keys.
  if (copyAttachmentIds.length) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "copyAttachmentIds is temporarily unavailable (attachment clone redesign)."
    );
  }

  const capturedBy = captureUsername(username);

  const createRes = await runWithRequestContext(event, (txn) => [
    txn.query(
      `WITH src_img AS (
         INSERT INTO quotation_source_images (
           source_quotation_id, source_code, sales_owner_username, workflow_status, business_outcome,
           customer_id, contact_id, customer_snapshot_id, contact_snapshot_id, captured_by
         ) VALUES ($1, $2, $3, $4::workflow_status_enum, $5::business_outcome_enum,
           $6, $7, $8, $9, $10)
         RETURNING id
       ),
       ins AS (
         INSERT INTO quotations (
           sales_owner_username, customer_id, contact_id, cloned_from_snapshot_id, created_by
         )
         SELECT $11, $12, $13, src_img.id, $14 FROM src_img
         RETURNING quotation_code
       ),
       cyc AS (
         INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type)
         SELECT quotation_code, 1, 'new' FROM ins RETURNING id, quotation_code
       ),
       link AS (
         UPDATE quotations q SET current_cycle_id = cyc.id FROM cyc WHERE q.quotation_code = cyc.quotation_code
         RETURNING q.quotation_code AS new_code, cyc.id AS cycle_id
       ),
       ins_sales AS (
         INSERT INTO quotation_sales_data (
           workflow_cycle_id, quotation_code, ${SALES_DATA_COPY_COLUMN_LIST}
         )
         SELECT link.cycle_id, link.new_code, ${salesDataCopySelectList("s")}
         FROM link
         JOIN quotation_sales_data s ON s.workflow_cycle_id = $15
       ),
       ${copyLineItemsInsertSql(1).trim()},
       ${lineChildInsertCtes()},
       ins_minutes AS (
         INSERT INTO quotation_development_minutes (workflow_cycle_id, quotation_code)
         SELECT cycle_id, new_code FROM link
       ),
       ins_intake AS (
         INSERT INTO quotation_executor_intake (workflow_cycle_id, quotation_code)
         SELECT cycle_id, new_code FROM link
       ),
       ins_cons AS (
         INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code)
         SELECT cycle_id, new_code FROM link
       ),
       evt AS (
         INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         )
         SELECT link.new_code, link.cycle_id, NULL, 'draft'::workflow_status_enum,
           'clone'::workflow_action_type_enum, $11, $16
         FROM link
       )
       SELECT new_code, cycle_id FROM link`,
      [
        quotationCode(sourceRow),
        quotationCode(sourceRow),
        sourceRow.sales_owner_username,
        sourceRow.workflow_status,
        sourceRow.business_outcome,
        sourceRow.customer_id,
        sourceRow.contact_id,
        sourceRow.customer_snapshot_id,
        sourceRow.contact_snapshot_id,
        capturedBy,
        username,
        customerId,
        contactId,
        createdBy,
        sourceCycleId,
        role,
      ]
    ),
  ]);

  const { new_code: newCode } = createRes[0].rows[0];

  return buildQuotationDetail(await fetchQuotationRow(newCode));
}

async function updateBusinessOutcome(event, row, { businessOutcome }) {
  if (row.workflow_status !== "approved") {
    return fail(409, "CONFLICT", "Business outcome can only change when workflow is approved.");
  }
  const current = row.business_outcome;
  const allowed = {
    not_updated: ["sent_to_customer", "won", "lost"],
    sent_to_customer: ["won", "lost"],
    won: [],
    lost: [],
  };
  if (!allowed[current]?.includes(businessOutcome)) {
    return fail(409, "CONFLICT", "Invalid business outcome transition.");
  }

  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotations SET business_outcome = $1::business_outcome_enum WHERE quotation_code = $2 RETURNING quotation_code`,
      [businessOutcome, quotationCode(row)]
    ),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
       ) VALUES ($1, $2, 'approved'::workflow_status_enum, 'approved'::workflow_status_enum,
         'outcome_update'::workflow_action_type_enum, $3, 'SALES', $4)`,
      [quotationCode(row), row.current_cycle_id, getPrincipal(event).username, businessOutcome]
    ),
  ]);
  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

module.exports = {
  buildListQuotationsQuery,
  listQuotations,
  listQuotationsForCustomer,
  updateDraftQuotation,
  createDraftQuotation,
  cancelQuotation,
  prepareResubmit,
  cloneQuotation,
  updateBusinessOutcome,
  buildQuotationDetail,
};
