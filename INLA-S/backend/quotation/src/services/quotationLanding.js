const { query } = require("inla-s-db");
const { mapQuotation, mapCycle, mapLineItemSummaryRow, mapExecutorConsolidation } = require("./mappers");
const { loadTasks, loadTaskHistory } = require("./aggregate");
const { quotationCode } = require("../lib/quotationKey");
const { isCarriedFromPreviousCycle, loadCycleRow, loadPreviousCycleResult } = require("./previousCycle");

const LINE_ITEMS_SUMMARY_SQL = `
  SELECT
    li.line_number,
    li.item_name,
    li.quantity,
    li.quantity_unit,
    li.production_volume,
    li.production_volume_unit,
    li.inner_length_mm,
    li.inner_width_mm,
    li.inner_height_mm,
    li.outer_length_mm,
    li.outer_width_mm,
    li.outer_height_mm,
    li.layer_count,
    li.flute_type,
    s.box_category,
    s.box_style,
    ex.unit_price,
    ex.executor_rejected,
    ex.executor_rejection_reason,
    ex.line_remark,
    ex.sales_won,
    ex.sales_actual_unit_price,
    ex.sales_lost_reason,
    r.printing_plate_cost,
    r.die_cost,
    li.created_at
  FROM quotation_line_items li
  LEFT JOIN quotation_line_items_sales s
    ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
  LEFT JOIN quotation_line_execution ex
    ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
  LEFT JOIN quotation_line_items_rnd r
    ON r.quotation_code = li.quotation_code AND r.line_number = li.line_number
  WHERE li.quotation_code = $1
  ORDER BY li.line_number`;

/**
 * GET `/quotations/{code}` landing — line-items summary plus the consolidation header (price, VAT, terms).
 * `currentCycle` + `tasks` của vòng hiện tại (kèm `slaAlertState`, `slaDeadlineAt`) cho đầu trang;
 * `taskHistory` (task mọi vòng) cho tab «Lịch sử SLA».
 * Gửi lại (2026-12-09): `quotation.currentCycleType`, cờ `carriedFromPreviousCycle` từng SKU và
 * `previousCycleResult` (kết quả vòng trước, null khi chu kỳ hiện tại không phải `re_submit`).
 * Nháp gửi lại: `resubmitReason` đang lưu, để form sửa nháp hiện và cho sửa; chu kỳ khác không có field.
 */
async function loadQuotationLanding(quotationRow) {
  const qc = quotationCode(quotationRow);
  const cancelled = quotationRow.workflow_status === "cancelled";
  const [lines, consolidation, cycle, tasks, taskHistory] = await Promise.all([
    query(LINE_ITEMS_SUMMARY_SQL, [qc]),
    query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [
      quotationRow.current_cycle_id,
    ]),
    loadCycleRow(quotationRow.current_cycle_id),
    quotationRow.current_cycle_id
      ? loadTasks(quotationRow.current_cycle_id, { cancelled })
      : [],
    loadTaskHistory(qc, { cancelled }),
  ]);
  const quotation = mapQuotation(quotationRow);
  // Hàng landing chỉ đọc bảng `quotations`: mã nguồn clone lấy từ bản chụp nguồn khi có.
  if (quotationRow.cloned_from_snapshot_id && quotation.clonedFromCode === undefined) {
    const source = await query(`SELECT source_code FROM quotation_source_snapshot WHERE id = $1`, [
      quotationRow.cloned_from_snapshot_id,
    ]);
    quotation.clonedFromCode = source.rows[0]?.source_code ?? undefined;
  }
  if (cycle) quotation.currentCycleType = cycle.cycle_type;
  return {
    quotation,
    currentCycle: mapCycle(cycle),
    tasks,
    taskHistory,
    ...(cycle?.cycle_type === "re_submit" ? { resubmitReason: cycle.resubmit_reason ?? null } : {}),
    lineItems: lines.rows.map((row) => ({
      ...mapLineItemSummaryRow(row),
      carriedFromPreviousCycle: isCarriedFromPreviousCycle(row.created_at, cycle),
    })),
    executorConsolidation: mapExecutorConsolidation(consolidation.rows[0]),
    previousCycleResult: await loadPreviousCycleResult(qc, cycle),
  };
}

module.exports = { loadQuotationLanding, LINE_ITEMS_SUMMARY_SQL };