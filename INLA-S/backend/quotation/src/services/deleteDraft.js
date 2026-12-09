const { runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { quotationCode } = require("../lib/quotationKey");
const { requestQuotationObjectsCleanup } = require("./storageCleanup");

const LINE_CHILD_TABLES = [
  "quotation_line_items_rnd_print_plates",
  "quotation_line_items_qa",
  "quotation_line_items_rnd",
  "quotation_line_items_sales",
  "quotation_line_execution",
];

const CYCLE_PAYLOAD_TABLES = [
  "quotation_sales_data",
  "quotation_executor_consolidation",
];

function deleteDraftQuotationTxStmts(txn, code) {
  // quotation_attachments có FK RESTRICT tới quotation_line_items → xóa trước dòng.
  const stmts = [txn.query(`DELETE FROM quotation_attachments WHERE quotation_code = $1`, [code])];
  for (const table of LINE_CHILD_TABLES) {
    stmts.push(txn.query(`DELETE FROM ${table} WHERE quotation_code = $1`, [code]));
  }
  stmts.push(txn.query(`DELETE FROM quotation_line_items WHERE quotation_code = $1`, [code]));
  for (const table of CYCLE_PAYLOAD_TABLES) {
    stmts.push(txn.query(`DELETE FROM ${table} WHERE quotation_code = $1`, [code]));
  }
  stmts.push(
    txn.query(`DELETE FROM quotation_tasks WHERE quotation_code = $1`, [code]),
    txn.query(`DELETE FROM quotation_revisions WHERE quotation_code = $1`, [code]),
    txn.query(`DELETE FROM quotation_workflow_events WHERE quotation_code = $1`, [code]),
    txn.query(
      `UPDATE quotations SET current_cycle_id = NULL
       WHERE quotation_code = $1 AND workflow_status = 'draft'::workflow_status_enum`,
      [code]
    ),
    txn.query(`DELETE FROM workflow_cycles WHERE quotation_code = $1`, [code]),
    txn.query(
      `DELETE FROM quotations
       WHERE quotation_code = $1 AND workflow_status = 'draft'::workflow_status_enum
       RETURNING quotation_code`,
      [code]
    )
  );
  return stmts;
}

async function hardDeleteDraftQuotation(event, row) {
  if (row.workflow_status !== "draft") {
    return fail(409, "CONFLICT", "Only draft quotations can be deleted.");
  }
  // Nháp gửi lại (đã từng gửi): giữ lịch sử, chỉ Hủy (`POST …/cancel`). Bảng append-only cũng chặn DELETE.
  if (row.cycle_type === "re_submit") {
    return fail(409, "CONFLICT", "A re-submit draft cannot be deleted; cancel it instead.");
  }

  const code = quotationCode(row);
  const results = await runWithRequestContext(event, (txn) => deleteDraftQuotationTxStmts(txn, code));
  const deleted = results[results.length - 1];
  if (!deleted?.rows?.[0]) {
    return fail(409, "CONFLICT", "Only draft quotations can be deleted.");
  }
  // Sau khi DB commit: dọn file S3 qua Lambda s3; lỗi chỉ ghi log.
  await requestQuotationObjectsCleanup(code);
  return null;
}

module.exports = { hardDeleteDraftQuotation, deleteDraftQuotationTxStmts };