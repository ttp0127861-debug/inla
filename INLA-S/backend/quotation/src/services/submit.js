const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { validateSubmitCustomerContact, hasActiveSalesRelation, customerNotAssigned } = require("./references");
const { fetchLineItemRows, validateLineItemsForSubmit } = require("./lineItems");
const { SUBMIT_TASK_TYPES, slaSourceSql, slaColumnsSql } = require("./sla");
const { buildQuotationDetail } = require("./aggregate");
const { fetchQuotationRow } = require("./access");
const { captureHeaderSnapshotsTxn, captureUsername } = require("./headerSnapshots");
const { quotationCode } = require("../lib/quotationKey");

async function nextRevisionNumber(quotationId) {
  const result = await query(
    `SELECT COALESCE(max(revision_number), 0) + 1 AS n FROM quotation_revisions WHERE quotation_code = $1`,
    [quotationId]
  );
  return result.rows[0].n;
}

async function submitQuotation(event, row, { resubmitReason }, { requireResubmit = false } = {}) {
  if (row.workflow_status !== "draft") {
    return fail(409, "CONFLICT", "Quotation must be in draft to submit.");
  }
  if (!row.current_cycle_id) return fail(409, "CONFLICT", "No workflow cycle.");
  const cycleResult = await query(`SELECT * FROM workflow_cycles WHERE id = $1`, [row.current_cycle_id]);
  const cycleRow = cycleResult.rows[0];
  if (!cycleRow || cycleRow.submitted_at) {
    return fail(409, "CONFLICT", "Current cycle was already submitted.");
  }
  if (requireResubmit && cycleRow.cycle_type !== "re_submit") {
    return fail(400, "VALIDATION_ERROR", "Quotation is not in a re-submit cycle; use POST /quotations/{code}/submit.");
  }
  // Lý do gửi lại nhập lúc mở chu kỳ (`resubmit/prepare`, 2026-12-09); body chỉ cần khi muốn ghi đè.
  const reason = resubmitReason || cycleRow.resubmit_reason || null;
  if (cycleRow.cycle_type === "re_submit" && !reason) {
    return fail(400, "VALIDATION_ERROR", "resubmitReason is required for re-submit.");
  }
  if (!row.customer_id || !row.contact_id) {
    return fail(400, "VALIDATION_ERROR", "Draft must reference a customer and contact.");
  }
  // Quan hệ Sales chủ – khách phải còn hiệu lực lúc gửi, như lúc tạo/lưu nháp (ADMIN có thể gỡ sau khi lưu nháp).
  if (!(await hasActiveSalesRelation(row.customer_id, row.sales_owner_username))) {
    return customerNotAssigned();
  }

  const custErr = await validateSubmitCustomerContact(row.customer_id, row.contact_id);
  if (custErr) return custErr;

  const lineRows = await fetchLineItemRows(quotationCode(row));
  const lineErr = validateLineItemsForSubmit(lineRows);
  if (lineErr) return lineErr;

  const { username, role } = getPrincipal(event);
  const capturedBy = captureUsername(username);
  const qc = quotationCode(row);
  const revisionNumber = await nextRevisionNumber(qc);
  const revisionCode = `REV-${String(revisionNumber).padStart(2, "0")}`;
  const detail = await buildQuotationDetail(row);
  const snapshotJson = JSON.stringify({
    submittedAt: new Date().toISOString(),
    quotation: detail.quotation,
    currentCycle: detail.currentCycle,
    salesData: detail.salesData,
    lineItems: detail.lineItems,
  });

  const fromStatus = row.workflow_status;

  const results = await runWithRequestContext(event, (txn) => {
    const stmts = [
      txn.query(
        `UPDATE workflow_cycles SET resubmit_reason = COALESCE($1, resubmit_reason),
         submitted_at = now(), submitted_by = $2 WHERE id = $3`,
        [reason, username, row.current_cycle_id]
      ),
      // Gộp chụp snapshot khách/liên hệ + đổi trạng thái draft → qa_rnd_review (xem headerSnapshots.js).
      captureHeaderSnapshotsTxn(txn, qc, row.customer_id, row.contact_id, capturedBy, "qa_rnd_review"),
      // Đóng task «Soạn nháp» (`061`). Nháp tạo trước `061` không có task: câu này không đổi dòng nào.
      txn.query(
        `UPDATE quotation_tasks SET task_status = 'completed'::task_status_enum, completed_at = now()
         WHERE cycle_id = $1 AND task_type = 'sales_draft'::task_type_enum
           AND task_status <> 'completed'::task_status_enum`,
        [row.current_cycle_id]
      ),
    ];
    for (const taskType of SUBMIT_TASK_TYPES) {
      // SLA theo phiên bản cấu hình đang hiệu lực (`057`); thiếu cấu hình → DB lỗi, cả submit rollback.
      stmts.push(
        txn.query(
          `INSERT INTO quotation_tasks (
             quotation_code, cycle_id, task_type, task_status, started_at,
             sla_duration_hours, sla_configuration_id, sla_started_at, sla_deadline_at
           )
           SELECT $1, $2, $3::task_type_enum, 'in_progress', now(), ${slaColumnsSql()}
           FROM ${slaSourceSql("$3", "$4")}
           ON CONFLICT (cycle_id, task_type) DO NOTHING`,
          [qc, row.current_cycle_id, taskType, cycleRow.cycle_type]
        )
      );
    }
    stmts.push(
      txn.query(
        `INSERT INTO quotation_revisions (
           quotation_code, cycle_id, revision_number, revision_code, snapshot_jsonb, created_by
         ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [qc, row.current_cycle_id, revisionNumber, revisionCode, snapshotJson, username]
      ),
      txn.query(
        `INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
         ) VALUES ($1, $2, $3::workflow_status_enum, 'qa_rnd_review'::workflow_status_enum,
           'submit'::workflow_action_type_enum, $4, $5, $6)`,
        [qc, row.current_cycle_id, fromStatus, username, role, reason]
      )
    );
    return stmts;
  });

  const headerSnapAndStatus = results[1];
  if (headerSnapAndStatus?.rows?.[0]?.quotation_code !== qc) {
    return fail(409, "CONFLICT", "Quotation must be in draft to submit.");
  }

  return buildQuotationDetail(await fetchQuotationRow(qc));
}

module.exports = { submitQuotation };