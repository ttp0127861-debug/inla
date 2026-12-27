const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal, claimsOf } = require("../middleware/auth");
const { hasActiveSalesRelation, customerNotAssigned } = require("./references");
const { mapQuotation, mapQuotationTableRow } = require("./mappers");
const { SELECT_QUOTATION, fetchQuotationRow, appendReadScopeWhere, readScopeOf } = require("./access");
const { assertCustomerAndContactForSales } = require("./references");
const {
  SALES_DATA_COPY_COLUMN_LIST,
  salesDataCopySelectList,
} = require("./sqlHelpers");
const { computeSlaAlertState } = require("./sla");
const { slaStateSql } = require("./taskInbox");
const {
  captureUsername,
  captureHeaderSnapshotsTxn,
  resolveLivingIdsForResubmit,
  resolveLivingIdsForClone,
  QUOTATION_HEADER_JOINS,
  QUOTATION_LIST_CUSTOMER_NAME_JOINS,
  QUOTATION_LIST_CUSTOMER_NAME_SQL,
} = require("./headerSnapshots");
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
  DRAFT_GUARD_SQL,
} = require("./lineItemBm02");
const { quotationCode } = require("../lib/quotationKey");
const { salesAttachmentSyncStatements } = require("./attachments");
const {
  SALES_DRAFT_SECTIONS,
  copyAttachmentObjects,
  attachmentInsertStatement,
  runLoggingOrphans,
  withMissingAttachments,
} = require("./cloneAttachments");
const { listOrderBySql } = require("./quotationListOrder");
const { escapeLike } = require("../lib/escapeLike");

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
    params.push(`%${escapeLike(filters.q)}%`);
    const idx = params.length;
    where.push(
      `(q.quotation_code ILIKE $${idx} ESCAPE '\\' OR COALESCE(c.name, qci.name) ILIKE $${idx} ESCAPE '\\')`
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
  // `current_cycle_type`: dòng nháp gửi lại (re_submit) hiện badge «GỬI LẠI» và nút Hủy thay vì Xóa nháp.
  const listSql = `SELECT q.*, ${QUOTATION_LIST_CUSTOMER_NAME_SQL}, wc.cycle_type AS current_cycle_type
     FROM quotations q
     ${listJoins}
     LEFT JOIN workflow_cycles wc ON wc.id = q.current_cycle_id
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

  // Có nhóm đọc mọi báo giá thì không đòi quan hệ Sales–khách; phạm vi dòng do appendReadScopeWhere lo.
  if (!readScopeOf(event).reader) {
    const allowed = await hasActiveSalesRelation(customerId, getPrincipal(event).username);
    if (!allowed) return fail(404, "NOT_FOUND", "Customer not found.");
  }

  const params = [customerId];
  // Rời `draft` thì `q.customer_id` = NULL, khách nằm ở snapshot.
  const where = [`COALESCE(q.customer_id, qci.source_customer_id) = $1`];
  appendReadScopeWhere(event, where, params);

  const whereSql = where.join(" AND ");
  const countResult = await query(
    `SELECT count(*)::int AS total
     FROM quotations q
     LEFT JOIN quotation_customer_snapshot qci ON qci.id = q.customer_snapshot_id
     WHERE ${whereSql}`,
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

async function updateDraftQuotation(event, row, data) {
  const cycle = await query(`SELECT submitted_at, cycle_type FROM workflow_cycles WHERE id = $1`, [row.current_cycle_id]);
  const lock = assertDraftQuotationEditable(row.workflow_status, cycle.rows[0]?.submitted_at);
  if (lock) return lock;
  // «Sửa lý do» trong form nháp gửi lại: chỉ chu kỳ re_submit có lý do. Rỗng → NULL (submit sẽ đòi lại lý do).
  if (data.resubmitReason !== undefined && cycle.rows[0]?.cycle_type !== "re_submit") {
    return fail(400, "VALIDATION_ERROR", "resubmitReason is only accepted on a re-submit draft.");
  }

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
    if (data.resubmitReason !== undefined) {
      stmts.push(
        txn.query(
          `UPDATE workflow_cycles SET resubmit_reason = $1
           WHERE id = $2 AND submitted_at IS NULL AND cycle_type = 're_submit'::cycle_type_enum`,
          [data.resubmitReason, row.current_cycle_id]
        )
      );
    }

    for (const n of toDelete) {
      stmts.push(
        txn.query(
          `DELETE FROM quotation_attachments WHERE quotation_code = $1 AND line_number = $2 AND ${DRAFT_GUARD_SQL}`,
          [code, n]
        ),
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
      // Task «Soạn nháp» (`061`): không SLA; đóng khi submit (`submit.js`).
      txn.query(
        `INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, started_at)
         SELECT quotation_code, id, 'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now()
         FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`,
        [code]
      ),
      txn.query(
        `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code)
         SELECT id, quotation_code FROM workflow_cycles
         WHERE quotation_code = $1 AND cycle_number = 1`,
        [code]
      ),
    ];
    stmts.push(
      txn.query(`INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code) ${cycleSelect}`, [code])
    );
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
  const qc = quotationCode(row);
  // `now()` cố định trong transaction: chỉ đúng khi câu UPDATE đầu vừa hủy báo giá này.
  const cancelledNow = `q.quotation_code = $1 AND q.cancelled_at = now()`;

  await runWithRequestContext(event, (txn) => [
    txn.query(
      `WITH upd AS (
         UPDATE quotations SET workflow_status = 'cancelled'::workflow_status_enum,
           cancelled_at = now(), cancelled_by = $1
         WHERE quotation_code = $2 AND workflow_status <> 'cancelled'::workflow_status_enum
         RETURNING quotation_code
       )
       INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       )
       SELECT $2, $3, $4::workflow_status_enum, 'cancelled'::workflow_status_enum,
         'cancel'::workflow_action_type_enum, $1, $5
       FROM upd`,
      [cancelledBy, qc, row.current_cycle_id, fromStatus, role]
    ),
    // Câu riêng (không gộp CTE) để thấy cả task do bước vừa hoàn thành song song tạo ra.
    txn.query(
      `UPDATE quotation_tasks t SET
         task_status = 'completed'::task_status_enum,
         completed_at = now(),
         sla_completed_at = now(),
         sla_alert_state = (${slaStateSql("t")})::sla_alert_state_enum
       FROM quotations q
       WHERE ${cancelledNow} AND t.cycle_id = q.current_cycle_id
         AND t.task_status <> 'completed'::task_status_enum`,
      [qc]
    ),
    txn.query(
      `UPDATE workflow_cycles wc SET ended_at = now()
       FROM quotations q
       WHERE ${cancelledNow} AND wc.id = q.current_cycle_id AND wc.ended_at IS NULL`,
      [qc]
    ),
  ]);

  return buildQuotationDetail(await fetchQuotationRow(qc));
}

/**
 * Sales chủ hủy nháp gửi lại (user decision 2026-12-09): nháp đã từng gửi không xóa cứng được, chỉ Hủy → `cancelled`.
 * Rời `draft` phải chụp snapshot khách / liên hệ trong cùng câu UPDATE (CHECK `quotations_draft_live_pair_chk`),
 * kèm `cancelled_at` / `cancelled_by` (CHECK của `cancelled`). Đóng task «Soạn nháp», kết thúc chu kỳ.
 */
async function cancelResubmitDraft(event, row) {
  if (row.workflow_status !== "draft" || row.cycle_type !== "re_submit") {
    return fail(409, "CONFLICT", "Sales can only cancel a re-submit draft; delete a new draft instead.");
  }
  const qc = quotationCode(row);
  const { username, role } = getPrincipal(event);
  const cancelledBy = captureUsername(username);
  const cycleId = row.current_cycle_id;
  // Các câu sau chỉ chạy khi câu đầu đã chuyển báo giá sang `cancelled` (cùng transaction).
  const cancelledNow = `EXISTS (
    SELECT 1 FROM quotations WHERE quotation_code = $2 AND workflow_status = 'cancelled'::workflow_status_enum
  )`;

  const results = await runWithRequestContext(event, (txn) => [
    captureHeaderSnapshotsTxn(txn, qc, row.customer_id, row.contact_id, cancelledBy, "cancelled", cancelledBy),
    txn.query(
      `UPDATE quotation_tasks SET task_status = 'completed'::task_status_enum, completed_at = now()
       WHERE cycle_id = $1 AND task_type = 'sales_draft'::task_type_enum
         AND task_status <> 'completed'::task_status_enum AND ${cancelledNow}`,
      [cycleId, qc]
    ),
    txn.query(
      `UPDATE workflow_cycles SET ended_at = now() WHERE id = $1 AND ended_at IS NULL AND ${cancelledNow}`,
      [cycleId, qc]
    ),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       )
       SELECT $2, $1, 'draft'::workflow_status_enum, 'cancelled'::workflow_status_enum,
         'cancel'::workflow_action_type_enum, $3, $4
       WHERE ${cancelledNow}`,
      [cycleId, qc, cancelledBy, role]
    ),
  ]);
  if (results[0]?.rows?.[0]?.quotation_code !== qc) {
    return fail(409, "CONFLICT", "Quotation is no longer a draft.");
  }
  return buildQuotationDetail(await fetchQuotationRow(qc));
}

/**
 * Mở chu kỳ gửi lại (user decision 2026-12-09): chỉ từ `rejected`, lý do bắt buộc và lưu ngay vào chu kỳ mới.
 * Một câu SQL: chặn khi báo giá đã đổi trạng thái / chu kỳ (bấm hai lần → 409); chụp kết quả EXECUTOR từng SKU
 * vào `quotation_cycle_line_results` (`063`) trước khi `resubmitCopyLineItemsSql` xóa (các CTE cùng đọc dữ liệu
 * trước câu lệnh); kết thúc chu kỳ cũ (`ended_at`) và hoàn thành task `sales_closing` của nó.
 */
async function prepareResubmit(event, row, { resubmitReason }) {
  if (row.workflow_status !== "rejected") {
    return fail(409, "CONFLICT", "Re-submit is only allowed from a rejected quotation.");
  }

  const living = await resolveLivingIdsForResubmit(row);
  if (living.statusCode) return living;
  const { customerId, contactId } = living;
  // Kiểm trước khi mở chu kỳ: mất quan hệ thì nháp không lưu / gửi được mà cũng không quay lại `rejected`.
  if (!(await hasActiveSalesRelation(customerId, row.sales_owner_username))) {
    return customerNotAssigned();
  }

  const prevCycleId = row.current_cycle_id;
  const [cycleNumber, closingTask] = await Promise.all([
    query(
      `SELECT COALESCE(max(cycle_number), 0) + 1 AS n FROM workflow_cycles WHERE quotation_code = $1`,
      [quotationCode(row)]
    ),
    query(
      `SELECT sla_started_at, sla_deadline_at FROM quotation_tasks
       WHERE cycle_id = $1 AND task_type = 'sales_closing'::task_type_enum`,
      [prevCycleId]
    ),
  ]);
  const task = closingTask.rows[0];
  const closingAlert = task
    ? computeSlaAlertState(task.sla_started_at, task.sla_deadline_at, null, new Date())
    : "normal";

  const { username, role } = getPrincipal(event);
  const fromStatus = row.workflow_status;

  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `WITH new_cyc AS (
         INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type, resubmit_reason)
         SELECT q.quotation_code, $2::int, 're_submit'::cycle_type_enum, $9::text
         FROM quotations q
         WHERE q.quotation_code = $1
           AND q.workflow_status = 'rejected'::workflow_status_enum
           AND q.current_cycle_id = $4
         RETURNING id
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
       snap_results AS (
         INSERT INTO quotation_cycle_line_results (
           cycle_id, quotation_code, line_number, item_name, unit_price,
           executor_rejected, executor_rejection_reason, captured_by
         )
         SELECT $4::uuid, li.quotation_code, li.line_number, li.item_name, ex.unit_price,
           COALESCE(ex.executor_rejected, false), ex.executor_rejection_reason, $10::text
         FROM upd
         JOIN quotation_line_items li ON li.quotation_code = upd.quotation_code
         LEFT JOIN quotation_line_execution ex
           ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
       ),
       end_prev AS (
         UPDATE workflow_cycles wc SET ended_at = now()
         FROM upd WHERE wc.id = $4 AND wc.ended_at IS NULL
       ),
       close_task AS (
         UPDATE quotation_tasks t SET
           task_status = 'completed'::task_status_enum,
           completed_at = now(),
           sla_completed_at = now(),
           sla_alert_state = $11::sla_alert_state_enum
         FROM upd
         WHERE t.cycle_id = $4 AND t.task_type = 'sales_closing'::task_type_enum
           AND t.task_status <> 'completed'::task_status_enum
         RETURNING t.quotation_code
       ),
       close_task_event AS (
         INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         )
         SELECT quotation_code, $4, $5::workflow_status_enum, $5::workflow_status_enum,
           'task_complete'::workflow_action_type_enum, $3, $6
         FROM close_task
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
       ins_cons AS (
         INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code)
         SELECT cycle_id, quotation_code FROM upd
       ),
       ins_draft_task AS (
         -- Vòng gửi lại bắt đầu bằng nháp: task «Soạn nháp» (061), không SLA.
         INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, started_at)
         SELECT quotation_code, cycle_id, 'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now()
         FROM upd
       ),
       evt AS (
         INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
         )
         SELECT upd.quotation_code, upd.cycle_id, $5::workflow_status_enum, 'draft'::workflow_status_enum,
           'resubmit_open'::workflow_action_type_enum, $3, $6, $9::text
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
        resubmitReason,
        captureUsername(username),
        closingAlert,
      ]
    ),
  ]);
  if (!results?.[0]?.rows?.[0]?.cycle_id) {
    return fail(409, "CONFLICT", "Quotation is no longer rejected.");
  }

  return buildQuotationDetail(await fetchQuotationRow(quotationCode(row)));
}

/**
 * Clone dispatcher (user decision 2026-12-17). Quyền do handler quyết định trước khi gọi vào đây:
 * nguồn `draft` → Sales chủ (nháp → nháp, chỉ dữ liệu Sales); nguồn khác → ADMIN, `copyThroughStep` bắt buộc,
 * việc sao chép theo bước do `cloneThroughStep` làm (require lười: file đó có thể được thay/stub độc lập).
 */
async function cloneQuotation(event, sourceRow, { copyThroughStep }) {
  if (sourceRow.workflow_status === "draft") return cloneDraftForSales(event, sourceRow);
  const { cloneThroughStep } = require("./cloneThroughStep");
  return cloneThroughStep(event, sourceRow, { step: copyThroughStep });
}

/**
 * Sales chủ clone nháp của mình → nháp mới (chu kỳ 1 `new`), chỉ dữ liệu form Sales và file Sales (chép object S3 sang
 * mã mới trước khi ghi DB, xem `cloneAttachments.js`). QA / R&D / EXECUTOR để trống:
 * mỗi dòng vẫn có hàng execution, QA, R&D và 7 bản in rỗng (lưu theo UPDATE). Không SLA, không lịch sử nguồn, và KHÔNG ghi
 * event `clone` (bảng event append-only: nháp có event thì deleteDraft không xóa được; lịch sử bắt đầu từ lần Gửi).
 */
async function cloneDraftForSales(event, sourceRow) {
  const living = await resolveLivingIdsForClone(sourceRow);
  if (living.statusCode) return living;
  const { customerId, contactId } = living;

  const { username } = getPrincipal(event);
  const capturedBy = captureUsername(username);
  const sourceCode = quotationCode(sourceRow);

  const codeRes = await query(`SELECT public.next_quotation_code($1, $2) AS code`, [
    sourceRow.sales_owner_username,
    claimsOf(event)?.sub ?? "",
  ]);
  const newQuotationCode = codeRes.rows[0].code;

  // Chép object S3 trước, ghi DB sau: S3 lỗi thì không tạo bản sao.
  const copied = await copyAttachmentObjects({
    sourceCode,
    targetCode: newQuotationCode,
    sections: SALES_DRAFT_SECTIONS,
  });
  if (copied.statusCode) return copied;

  // Nhiều statement tuần tự trong cùng transaction (như insertDraftQuotation): trong MỘT câu có CTE ghi dữ liệu, UPDATE
  // không thấy dòng vừa INSERT cùng câu, nên mỗi bước sau đọc lại dòng đã ghi ở statement trước.
  const code = newQuotationCode;
  const cycleOf = `SELECT id, quotation_code FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`;
  await runLoggingOrphans({ files: copied.files, targetCode: code }, () => runWithRequestContext(event, (txn) => [
    // (1) bản chụp nguồn + báo giá mới tham chiếu bản chụp
    txn.query(
      `WITH src_img AS (
         INSERT INTO quotation_source_snapshot (
           source_quotation_id, source_code, sales_owner_username, workflow_status, business_outcome,
           customer_id, contact_id, customer_snapshot_id, contact_snapshot_id, captured_by
         ) VALUES (NULL, $2, $3, $4::workflow_status_enum, $5::business_outcome_enum,
           $6, $7, $8, $9, $10)
         RETURNING id
       )
       INSERT INTO quotations (
         quotation_code, sales_owner_username, customer_id, contact_id, cloned_from_snapshot_id, created_by,
         customer_code, customer_name, contact_full_name
       )
       SELECT $1, $11, $12, $13, src_img.id, $14, c.code, c.name, cc.full_name
       FROM src_img, customers c, customer_contacts cc
       WHERE c.id = $12 AND cc.id = $13`,
      [
        code, // $1 — quotation_code (no column DEFAULT, migration 042)
        sourceCode, // $2 — source_code của bản chụp nguồn (`source_quotation_id` là uuid, nguồn khóa theo mã nên để NULL)
        sourceRow.sales_owner_username,
        sourceRow.workflow_status,
        sourceRow.business_outcome,
        sourceRow.customer_id,
        sourceRow.contact_id,
        sourceRow.customer_snapshot_id,
        sourceRow.contact_snapshot_id,
        capturedBy,
        sourceRow.sales_owner_username, // $11 — chủ bản sao = Sales chủ nguồn
        customerId,
        contactId,
        capturedBy, // $14 — created_by
      ]
    ),
    // (2) chu kỳ 1 loại new
    txn.query(`INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type) VALUES ($1, 1, 'new')`, [code]),
    // (3) trỏ báo giá tới chu kỳ hiện tại
    txn.query(
      `UPDATE quotations SET current_cycle_id =
         (SELECT id FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1)
       WHERE quotation_code = $1`,
      [code]
    ),
    // (4) dữ liệu Sales cấp chu kỳ, chép từ chu kỳ nguồn
    txn.query(
      `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code, ${SALES_DATA_COPY_COLUMN_LIST})
       SELECT wc.id, wc.quotation_code, ${salesDataCopySelectList("s")}
       FROM workflow_cycles wc
       JOIN quotation_sales_data s ON s.workflow_cycle_id = $2
       WHERE wc.quotation_code = $1 AND wc.cycle_number = 1`,
      [code, sourceRow.current_cycle_id]
    ),
    // (5) tổng hợp EXECUTOR rỗng
    txn.query(`INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code) ${cycleOf}`, [code]),
    // (6) task «Soạn nháp» (061), không SLA
    txn.query(
      `INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, started_at)
       SELECT quotation_code, id, 'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now()
       FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`,
      [code]
    ),
    // (7) dòng hàng: header + Sales chép từ nguồn, hàng execution/QA/R&D/7 bản in rỗng (cùng câu: con đọc RETURNING của header)
    txn.query(
      `WITH link AS (SELECT $2::text AS new_code),
       ${copyLineItemsInsertSql(1).trim()},
       ${lineChildInsertCtes()}
       SELECT 1`,
      [sourceCode, code]
    ),
    // (8) file Sales đã chép sang S3 (cần dòng hàng ở (7) cho FK; uploaded_by = người clone)
    ...(copied.files.length
      ? [attachmentInsertStatement(txn, { targetCode: code, actor: username, files: copied.files })]
      : []),
  ]));

  return withMissingAttachments(await buildQuotationDetail(await fetchQuotationRow(code)), copied.missing);
}

module.exports = {
  buildListQuotationsQuery,
  listQuotations,
  listQuotationsForCustomer,
  updateDraftQuotation,
  createDraftQuotation,
  cancelQuotation,
  cancelResubmitDraft,
  prepareResubmit,
  cloneQuotation,
  buildQuotationDetail,
};
