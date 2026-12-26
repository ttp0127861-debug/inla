/**
 * ADMIN clone báo giá KHÔNG phải nháp đến một bước (user decision 2026-12-17; hợp đồng: `openapi.yaml`
 * `POST /quotations/{code}/clone` + `GET /quotations/{code}/clone-options`).
 *
 * Bản sao thuộc Sales chủ của nguồn (`sales_owner_username`), `created_by` và actor của event `clone` là ADMIN.
 * Dữ liệu cộng dồn theo bước: Sales → QA/R&D/bản in → EXECUTOR (xem `STEPS`). Task và SLA tính từ lúc clone,
 * đúng cách `submit.js` / `tasks.completeTask` tạo task. File đính kèm đi theo đúng bước (2026-12-18, `cloneAttachments.js`):
 * Sales → file Sales; QA/R&D → thêm file R&D; EXECUTOR → thêm file EXECUTOR.
 *
 * File này tự đủ: không dùng lại câu SQL clone của `quotations.js` (đường Sales, chỉ chép dữ liệu Sales).
 */
const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { quotationCode } = require("../lib/quotationKey");
const { hasActiveSalesRelation } = require("./references");
const { fetchQuotationRow } = require("./access");
const { buildQuotationDetail } = require("./aggregate");
const { captureUsername } = require("./headerSnapshots");
const { SALES_DATA_COPY_COLUMN_LIST, salesDataCopySelectList } = require("./sqlHelpers");
const { LINE_HEADER_COLUMNS, LINE_SALES_COLUMNS } = require("./lineItemBm02");
const { QA_LINE_COLUMN_MAP } = require("./qaLineColumns");
const { RND_LINE_COLUMN_MAP, RND_PLATE_COLUMN_MAP, RND_PLATE_COUNT } = require("./rndLineColumns");
const { slaSourceSql, slaColumnsSql, salesClosingHours } = require("./sla");
const {
  ATTACHMENT_SECTIONS_BY_STEP,
  copyAttachmentObjects,
  attachmentInsertStatement,
  runLoggingOrphans,
  withMissingAttachments,
} = require("./cloneAttachments");

/** Bước clone theo thứ tự quy trình, kèm trạng thái kết quả (executor: approved hoặc rejected tùy dữ liệu). */
const STEPS = ["sales_draft", "sales_submitted", "qa_rnd", "executor"];

const RESULT_STATUS = {
  sales_draft: "draft",
  sales_submitted: "qa_rnd_review",
  qa_rnd: "executor_consolidation",
};

/** Trạng thái đã đi qua bước tương ứng (dự phòng khi thiếu task, ví dụ dữ liệu cũ hoặc báo giá đã hủy). */
const SUBMITTED_STATUSES = new Set(["qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed"]);
const QA_RND_DONE_STATUSES = new Set(["executor_consolidation", "approved", "rejected", "closed"]);
const EXECUTOR_DONE_STATUSES = new Set(["approved", "rejected", "closed"]);

/** Bước nguồn đã qua, theo thứ tự quy trình. Nguồn nháp → []. `executor` mang `resultStatus` approved | rejected. */
async function reachableSteps(sourceRow) {
  if (sourceRow.workflow_status === "draft") return [];
  const status = sourceRow.workflow_status;

  const done = await query(
    // Task bị đóng do hủy báo giá (completed_at = cancelled_at) không phải bước đã qua.
    `SELECT t.task_type::text AS task_type FROM quotation_tasks t
     JOIN quotations q ON q.quotation_code = t.quotation_code
     WHERE t.cycle_id = $1 AND t.task_status = 'completed'::task_status_enum
       AND t.completed_at IS DISTINCT FROM q.cancelled_at`,
    [sourceRow.current_cycle_id]
  );
  const completed = new Set(done.rows.map((r) => r.task_type));

  // Bước sau đã qua thì bước trước chắc chắn đã qua.
  const executor = completed.has("executor_consolidation") || EXECUTOR_DONE_STATUSES.has(status);
  const qaRnd = executor || completed.has("qa_rnd_review") || QA_RND_DONE_STATUSES.has(status);
  const submitted = qaRnd || Boolean(sourceRow.cycle_submitted_at) || SUBMITTED_STATUSES.has(status);

  const steps = [{ step: "sales_draft", resultStatus: RESULT_STATUS.sales_draft }];
  if (submitted) steps.push({ step: "sales_submitted", resultStatus: RESULT_STATUS.sales_submitted });
  if (qaRnd) steps.push({ step: "qa_rnd", resultStatus: RESULT_STATUS.qa_rnd });
  if (executor) {
    steps.push({ step: "executor", resultStatus: await executorResultStatus(quotationCode(sourceRow)) });
  }
  return steps;
}

/** approved nếu ≥ 1 SKU có đơn giá EXECUTOR chưa bị từ chối; ngược lại (mọi SKU bị từ chối) rejected. */
async function executorResultStatus(code) {
  const res = await query(
    `SELECT count(*) FILTER (WHERE unit_price IS NOT NULL AND executor_rejected = false)::int AS priced
     FROM quotation_line_execution WHERE quotation_code = $1`,
    [code]
  );
  return Number(res.rows[0]?.priced ?? 0) > 0 ? "approved" : "rejected";
}

function conflict(message) {
  return fail(409, "CONFLICT", message);
}

/**
 * Id khách / liên hệ SỐNG của nguồn (nguồn không phải nháp chỉ có snapshot) và kiểm còn tồn tại.
 * Mất khách/liên hệ → 409 (khác `resolveLivingIdsForClone` cũ trả 400).
 */
async function resolveLivingIds(row) {
  let customerId = row.customer_id;
  let contactId = row.contact_id;
  if (!customerId && row.customer_snapshot_id) {
    const snap = await query(`SELECT source_customer_id FROM quotation_customer_snapshot WHERE id = $1`, [
      row.customer_snapshot_id,
    ]);
    customerId = snap.rows[0]?.source_customer_id ?? null;
  }
  if (!contactId && row.contact_snapshot_id) {
    const snap = await query(`SELECT source_contact_id FROM quotation_contact_snapshot WHERE id = $1`, [
      row.contact_snapshot_id,
    ]);
    contactId = snap.rows[0]?.source_contact_id ?? null;
  }
  const gone = conflict("Customer or contact no longer exists.");
  if (!customerId || !contactId) return gone;
  const [cust, cont] = await Promise.all([
    query(`SELECT id FROM customers WHERE id = $1`, [customerId]),
    query(`SELECT id FROM customer_contacts WHERE id = $1 AND customer_id = $2`, [contactId, customerId]),
  ]);
  if (!cust.rows[0] || !cont.rows[0]) return gone;
  return { customerId, contactId };
}

/**
 * `XXX` của mã báo giá `QUO-YYMMDD-XXX-NNN` là 3 số cuối id của Sales chủ. ADMIN không có id đó nên lấy `XXX`
 * từ mã nguồn (cùng Sales chủ); mã cũ không khớp mẫu → chuỗi rỗng, DB điền `000`.
 */
function ownerUserIdHint(sourceCode) {
  const m = /^QUO-\d{6}-(\d{3})-\d+$/.exec(String(sourceCode ?? ""));
  return m ? m[1] : "";
}

// ——— SQL ———

const NEW_CYCLE = `(SELECT id FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1)`;

const columnList = (pairs) => pairs.map(([, col]) => col).join(", ");
const prefixed = (alias, pairs) => pairs.map(([, col]) => `${alias}.${col}`).join(", ");
const assignFrom = (alias, pairs) => pairs.map(([, col]) => `${col} = ${alias}.${col}`).join(", ");

/**
 * Header: ảnh chụp nguồn + (nếu rời nháp) snapshot khách/liên hệ + dòng `quotations`.
 * Params: $1 mã mới, $2 Sales chủ, $3 created_by (ADMIN), $4 status, $5 customerId, $6 contactId, $7 captured_by,
 * $8..$15 ảnh chụp nguồn (code, owner, status, outcome, customer_id, contact_id, customer_snapshot_id, contact_snapshot_id).
 */
function headerInsertSql(leavesDraft) {
  const srcImg = `src_img AS (
       INSERT INTO quotation_source_snapshot (
         source_quotation_id, source_code, sales_owner_username, workflow_status, business_outcome,
         customer_id, contact_id, customer_snapshot_id, contact_snapshot_id, captured_by
       ) VALUES (NULL, $8, $9, $10::workflow_status_enum, $11::business_outcome_enum, $12, $13, $14, $15, $7)
       RETURNING id
     )`;
  if (!leavesDraft) {
    return `WITH ${srcImg}
     INSERT INTO quotations (
       quotation_code, sales_owner_username, customer_id, contact_id, cloned_from_snapshot_id,
       workflow_status, created_by, customer_code, customer_name, contact_full_name
     )
     SELECT $1, $2, c.id, cc.id, src_img.id, $4::workflow_status_enum, $3, c.code, c.name, cc.full_name
     FROM src_img, customers c, customer_contacts cc
     WHERE c.id = $5 AND cc.id = $6 AND cc.customer_id = c.id
     RETURNING quotation_code`;
  }
  // Rời nháp: CHECK `quotations_draft_live_pair_chk` đòi id sống NULL + hai snapshot (xem headerSnapshots.js).
  return `WITH ${srcImg},
     cust_snap AS (
       INSERT INTO quotation_customer_snapshot (
         source_customer_id, code, customer_type, name, short_name, tax_id, phone, email,
         address_line, province, website, notes, status, created_at, created_by, captured_by
       )
       SELECT id, code, customer_type, name, short_name, tax_id, phone, email,
         address_line, province, website, notes, status, created_at, created_by, $7
       FROM customers WHERE id = $5
       RETURNING id
     ),
     cont_snap AS (
       INSERT INTO quotation_contact_snapshot (
         source_contact_id, source_customer_id, full_name, job_title, department, email, phone,
         notes, is_primary, status, created_at, created_by, captured_by
       )
       SELECT id, customer_id, full_name, job_title, department, email, phone,
         notes, is_primary, status, created_at, created_by, $7
       FROM customer_contacts WHERE id = $6 AND customer_id = $5
       RETURNING id
     )
     INSERT INTO quotations (
       quotation_code, sales_owner_username, customer_id, contact_id, customer_snapshot_id, contact_snapshot_id,
       cloned_from_snapshot_id, workflow_status, created_by, customer_code, customer_name, contact_full_name
     )
     SELECT $1, $2, NULL::uuid, NULL::uuid, cust_snap.id, cont_snap.id, src_img.id, $4::workflow_status_enum, $3,
       c.code, c.name, cc.full_name
     FROM src_img, cust_snap, cont_snap, customers c, customer_contacts cc
     WHERE c.id = $5 AND cc.id = $6 AND cc.customer_id = c.id
     RETURNING quotation_code`;
}

/** Chu kỳ 1 (`new`); rời nháp thì `submitted_at/by` = lúc clone. Params: $1 mã mới, $2 submitted_by (chỉ khi rời nháp). */
function cycleInsertSql(leavesDraft) {
  const extraCols = leavesDraft ? ", submitted_at, submitted_by" : "";
  const extraVals = leavesDraft ? ", now(), $2" : "";
  return `WITH cyc AS (
       INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type${extraCols})
       VALUES ($1, 1, 'new'::cycle_type_enum${extraVals})
       RETURNING id
     )
     UPDATE quotations q SET current_cycle_id = cyc.id
     FROM cyc WHERE q.quotation_code = $1
     RETURNING q.current_cycle_id AS cycle_id`;
}

/** Task đang mở có SLA lấy từ cấu hình hiệu lực (`057`), như `submit.js` / `tasks.nextTaskCte`. Params: $1 mã, $2 task_type. */
function openTaskWithSlaSql() {
  return `INSERT INTO quotation_tasks (
       quotation_code, cycle_id, task_type, task_status, started_at,
       sla_duration_hours, sla_configuration_id, sla_started_at, sla_deadline_at
     )
     SELECT $1, wc.id, $2::task_type_enum, 'in_progress'::task_status_enum, now(), ${slaColumnsSql()}
     FROM workflow_cycles wc
     CROSS JOIN LATERAL ${slaSourceSql("$2", "'new'")}
     WHERE wc.quotation_code = $1 AND wc.cycle_number = 1`;
}

/** Task Sales chốt kết quả, SLA cố định 24 h / 2 h (như `tasks.salesClosingTaskCte`). Params: $1 mã, $2 giờ. */
function salesClosingTaskSql() {
  return `INSERT INTO quotation_tasks (
       quotation_code, cycle_id, task_type, task_status, started_at,
       sla_duration_hours, sla_started_at, sla_deadline_at
     )
     SELECT $1, wc.id, 'sales_closing'::task_type_enum, 'in_progress'::task_status_enum, now(),
       $2::numeric, now(), now() + ($2::numeric * interval '1 hour')
     FROM workflow_cycles wc
     WHERE wc.quotation_code = $1 AND wc.cycle_number = 1`;
}

/** Hàng con rỗng cho mọi dòng (lưu sau này theo UPDATE): QA, R&D, execution. Params: $1 mã mới. */
function emptyChildSql(table) {
  return `INSERT INTO ${table} (quotation_code, line_number)
     SELECT quotation_code, line_number FROM quotation_line_items WHERE quotation_code = $1`;
}

function buildStatements(txn, ctx) {
  const { step, resultStatus, code, sourceCode, sourceCycleId, owner, actor, actorRole, capturedBy, source } = ctx;
  const attachmentFiles = ctx.attachmentFiles ?? [];
  const leavesDraft = step !== "sales_draft";
  const withQaRnd = step === "qa_rnd" || step === "executor";
  const withExecutor = step === "executor";
  const q = (text, params) => txn.query(text, params);

  const stmts = [
    q(headerInsertSql(leavesDraft), [
      code,
      owner,
      capturedBy,
      resultStatus,
      ctx.customerId,
      ctx.contactId,
      capturedBy,
      sourceCode,
      source.sales_owner_username,
      source.workflow_status,
      source.business_outcome,
      source.customer_id,
      source.contact_id,
      source.customer_snapshot_id,
      source.contact_snapshot_id,
    ]),
    q(cycleInsertSql(leavesDraft), leavesDraft ? [code, actor] : [code]),
    q(
      `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code, ${SALES_DATA_COPY_COLUMN_LIST})
       SELECT ${NEW_CYCLE}, $1, ${salesDataCopySelectList("s")}
       FROM (SELECT 1) one
       LEFT JOIN quotation_sales_data s ON s.workflow_cycle_id = $2`,
      [code, sourceCycleId]
    ),
    q(
      `INSERT INTO quotation_line_items (quotation_code, line_number, ${columnList(LINE_HEADER_COLUMNS)})
       SELECT $1, li.line_number, ${prefixed("li", LINE_HEADER_COLUMNS)}
       FROM quotation_line_items li WHERE li.quotation_code = $2`,
      [code, sourceCode]
    ),
    q(
      `INSERT INTO quotation_line_items_sales (quotation_code, line_number, ${columnList(LINE_SALES_COLUMNS)})
       SELECT $1, s.line_number, ${prefixed("s", LINE_SALES_COLUMNS)}
       FROM quotation_line_items_sales s WHERE s.quotation_code = $2`,
      [code, sourceCode]
    ),
    // File đính kèm cần dòng hàng đã có (FK) nên ghi ngay sau dòng hàng.
    ...(attachmentFiles.length
      ? [attachmentInsertStatement(txn, { targetCode: code, actor, files: attachmentFiles })]
      : []),
    q(emptyChildSql("quotation_line_execution"), [code]),
    q(emptyChildSql("quotation_line_items_qa"), [code]),
    q(emptyChildSql("quotation_line_items_rnd"), [code]),
    q(
      `INSERT INTO quotation_line_items_rnd_print_plates (quotation_code, line_number, plate_no)
       SELECT li.quotation_code, li.line_number, gs.n
       FROM quotation_line_items li
       CROSS JOIN generate_series(1, ${RND_PLATE_COUNT}) AS gs(n)
       WHERE li.quotation_code = $1`,
      [code]
    ),
    q(
      `INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code)
       VALUES (${NEW_CYCLE}, $1)`,
      [code]
    ),
  ];

  if (withQaRnd) {
    stmts.push(
      q(
        `UPDATE quotation_line_items_qa t SET ${assignFrom("s", QA_LINE_COLUMN_MAP)}
         FROM quotation_line_items_qa s
         WHERE t.quotation_code = $1 AND s.quotation_code = $2 AND s.line_number = t.line_number`,
        [code, sourceCode]
      ),
      q(
        `UPDATE quotation_line_items_rnd t SET ${assignFrom("s", RND_LINE_COLUMN_MAP)}
         FROM quotation_line_items_rnd s
         WHERE t.quotation_code = $1 AND s.quotation_code = $2 AND s.line_number = t.line_number`,
        [code, sourceCode]
      ),
      q(
        `UPDATE quotation_line_items_rnd_print_plates t SET ${assignFrom("s", RND_PLATE_COLUMN_MAP)}
         FROM quotation_line_items_rnd_print_plates s
         WHERE t.quotation_code = $1 AND s.quotation_code = $2
           AND s.line_number = t.line_number AND s.plate_no = t.plate_no`,
        [code, sourceCode]
      )
    );
  }
  if (withExecutor) {
    // Kết quả Sales chốt (`sales_*`) không chép: bản sao mới ở `approved` / `rejected`, chưa chốt.
    stmts.push(
      q(
        `UPDATE quotation_line_execution t SET unit_price = s.unit_price, line_remark = s.line_remark,
           executor_rejected = s.executor_rejected, executor_rejection_reason = s.executor_rejection_reason
         FROM quotation_line_execution s
         WHERE t.quotation_code = $1 AND s.quotation_code = $2 AND s.line_number = t.line_number`,
        [code, sourceCode]
      ),
      q(
        `UPDATE quotation_executor_consolidation t SET delivery_terms = s.delivery_terms,
           consolidation_note = s.consolidation_note, payment_terms = s.payment_terms, vat_rate = s.vat_rate
         FROM quotation_executor_consolidation s
         WHERE t.workflow_cycle_id = ${NEW_CYCLE} AND s.workflow_cycle_id = $2`,
        [code, sourceCycleId]
      )
    );
  }

  // Task «Soạn nháp» (`061`): đang làm khi ở nháp, đã xong khi rời nháp. Không SLA.
  stmts.push(
    q(
      leavesDraft
        ? `INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, started_at, completed_at)
           SELECT $1, id, 'sales_draft'::task_type_enum, 'completed'::task_status_enum, now(), now()
           FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`
        : `INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, started_at)
           SELECT $1, id, 'sales_draft'::task_type_enum, 'in_progress'::task_status_enum, now()
           FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`,
      [code]
    )
  );
  if (step === "sales_submitted") stmts.push(q(openTaskWithSlaSql(), [code, "qa_rnd_review"]));
  if (step === "qa_rnd") stmts.push(q(openTaskWithSlaSql(), [code, "executor_consolidation"]));
  if (step === "executor") stmts.push(q(salesClosingTaskSql(), [code, salesClosingHours(resultStatus)]));

  // Bảng event append-only (trigger 012 chặn DELETE): nháp có event không xóa được (deleteDraft), nên bản sao ở
  // step sales_draft (status draft) KHÔNG ghi event; các step rời nháp ghi đúng một event `clone`.
  if (leavesDraft) {
    stmts.push(
    q(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       )
       SELECT $1, id, NULL, $2::workflow_status_enum, 'clone'::workflow_action_type_enum, $3, $4
       FROM workflow_cycles WHERE quotation_code = $1 AND cycle_number = 1`,
      [code, resultStatus, actor, actorRole]
    )
    );
  }
  return stmts;
}

/**
 * ADMIN clone `sourceRow` (không phải nháp) đến `step`. Trả chi tiết bản sao (201) hoặc lỗi:
 * nguồn nháp → 404; `step` ngoài `STEPS` → 400; bước nguồn chưa qua → 409; khách/liên hệ mất hoặc Sales chủ
 * mất quan hệ khách → 409. Quyền theo vai và `copyThroughStep` bắt buộc do handler kiểm trước.
 */
async function cloneThroughStep(event, sourceRow, { step }) {
  if (sourceRow.workflow_status === "draft") return fail(404, "NOT_FOUND", "Quotation not found.");
  if (!STEPS.includes(step)) {
    return fail(400, "VALIDATION_ERROR", `copyThroughStep must be one of ${STEPS.join(", ")}.`);
  }

  const reached = (await reachableSteps(sourceRow)).find((s) => s.step === step);
  if (!reached) return conflict("The source quotation has not completed this step.");

  const living = await resolveLivingIds(sourceRow);
  if (living.statusCode) return living;

  const owner = sourceRow.sales_owner_username;
  if (!(await hasActiveSalesRelation(living.customerId, owner))) {
    return conflict("The Sales owner is no longer assigned to this customer.");
  }

  const sourceCode = quotationCode(sourceRow);
  const { username, role } = getPrincipal(event);
  const codeRes = await query(`SELECT public.next_quotation_code($1, $2) AS code`, [
    owner,
    ownerUserIdHint(sourceCode),
  ]);
  const code = codeRes.rows[0].code;

  // Chép object S3 trước, ghi DB sau: S3 lỗi thì không tạo bản sao (xem cloneAttachments.js).
  const copied = await copyAttachmentObjects({
    sourceCode,
    targetCode: code,
    sections: ATTACHMENT_SECTIONS_BY_STEP[step],
  });
  if (copied.statusCode) return copied;

  await runLoggingOrphans({ files: copied.files, targetCode: code }, () =>
    runWithRequestContext(event, (txn) =>
    buildStatements(txn, {
      step,
      resultStatus: reached.resultStatus,
      code,
      sourceCode,
      sourceCycleId: sourceRow.current_cycle_id,
      owner,
      actor: username,
      actorRole: role,
      capturedBy: captureUsername(username),
      customerId: living.customerId,
      contactId: living.contactId,
      source: sourceRow,
      attachmentFiles: copied.files,
    })
    )
  );

  return withMissingAttachments(await buildQuotationDetail(await fetchQuotationRow(code)), copied.missing);
}

module.exports = { cloneThroughStep, reachableSteps, STEPS };
