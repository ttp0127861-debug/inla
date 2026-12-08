const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { buildQuotationDetail } = require("./aggregate");
const { fetchQuotationRow } = require("./access");
const {
  fetchLineNumbersOrdered,
  fetchLineLayerCounts,
  fetchQaLinesForQuotation,
  assertQaSaveLineItems,
  qaLineCompareKey,
  fetchRndLinesForQuotation,
  assertRndSaveLineItems,
  rndLineCompareKey,
} = require("./qaRndLinePayload");
const { parseQaPayload, parseRndSavePayload } = require("./validation");
const { qaLineUpdateAssignments, qaLineUpdateParams } = require("./qaLineColumns");
const { rndLineUpdateAssignments, rndLineUpdateParams } = require("./rndLineColumns");
const { quotationCode } = require("../lib/quotationKey");
const { assertRolePayloadEditable } = require("./rolePayloadGate");
const { mapExecutorConsolidation } = require("./mappers");
const {
  fetchExecutorLinesForQuotation,
  assertExecutorSavePayload,
  executorLineCompareKey,
  executorHeaderCompareKey,
} = require("./lineItemExecutor");

/**
 * `PUT /quotations/{code}/qa` — QA lưu mọi dòng trong một lần (khuôn chung của các node workflow).
 * Thứ tự: cổng trạng thái (409) → body (400) → tập dòng + luật dòng `includesQaDetail: true` (400) → ghi.
 * Chỉ UPDATE dòng `true` có dữ liệu khác DB, mọi UPDATE trong một transaction. Người lưu sau thắng.
 * Trả `{ lineItems }`: dữ liệu QA đã lưu của các dòng gửi `includesQaDetail: true`.
 */
async function updateQa(event, row, body) {
  const gate = await assertRolePayloadEditable(row, "qa_rnd_review");
  if (gate) return gate;
  const { lineItems } = parseQaPayload(body);
  const qc = quotationCode(row);
  const layerCounts = await fetchLineLayerCounts(qc);
  const check = assertQaSaveLineItems(lineItems, layerCounts);
  if (check.statusCode) return check;
  if (check.detailLines.length === 0) return { lineItems: [] };

  const current = new Map((await fetchQaLinesForQuotation(qc)).map((l) => [l.lineNumber, l]));
  const changed = check.detailLines.filter(
    (line) => qaLineCompareKey(line) !== qaLineCompareKey(current.get(line.lineNumber))
  );
  const { setSql } = qaLineUpdateAssignments(3);
  if (changed.length) {
    await runWithRequestContext(event, (txn) =>
      changed.map((line) =>
        txn.query(
          `UPDATE quotation_line_items_qa SET
             ${setSql},
             updated_at = now()
           WHERE quotation_code = $1 AND line_number = $2`,
          [qc, line.lineNumber, ...qaLineUpdateParams(line)]
        )
      )
    );
  }
  const sent = new Set(check.detailLines.map((l) => l.lineNumber));
  const saved = changed.length ? await fetchQaLinesForQuotation(qc) : [...current.values()];
  return { lineItems: saved.filter((l) => sent.has(l.lineNumber)) };
}

/**
 * `PUT /quotations/{code}/rnd` — R&D lưu mọi dòng trong một lần (QUO-07, cùng khuôn với QA).
 * Thứ tự: cổng trạng thái (409) → body (400) → tập dòng + luật dòng `includesRndDetail: true` (400) → ghi.
 * Chỉ ghi dòng `true` có dữ liệu khác DB: UPDATE `quotation_line_items_rnd` + 7 dòng bảng in, một transaction.
 * Trả `{ lineItems }`: dữ liệu R&D đã lưu của các dòng gửi `includesRndDetail: true`.
 */
async function updateRnd(event, row, body) {
  const gate = await assertRolePayloadEditable(row, "qa_rnd_review");
  if (gate) return gate;
  const { lineItems } = parseRndSavePayload(body);
  const qc = quotationCode(row);
  const check = assertRndSaveLineItems(lineItems, await fetchLineNumbersOrdered(qc));
  if (check.statusCode) return check;
  if (check.detailLines.length === 0) return { lineItems: [] };

  const current = new Map((await fetchRndLinesForQuotation(qc)).map((l) => [l.lineNumber, l]));
  const changed = check.detailLines.filter(
    (line) => rndLineCompareKey(line) !== rndLineCompareKey(current.get(line.lineNumber))
  );
  if (changed.length) {
    const { setSql } = rndLineUpdateAssignments(3);
    await runWithRequestContext(event, (txn) =>
      changed.flatMap((line) => [
        txn.query(
          `UPDATE quotation_line_items_rnd SET
             ${setSql},
             updated_at = now()
           WHERE quotation_code = $1 AND line_number = $2`,
          [qc, line.lineNumber, ...rndLineUpdateParams(line)]
        ),
        txn.query(
          `UPDATE quotation_line_items_rnd_print_plates p SET
             color_system = v.color_system,
             formula_composition = v.formula_composition,
             quota = v.quota,
             trame = v.trame,
             anilox = v.anilox,
             updated_at = now()
           FROM jsonb_to_recordset($3::jsonb) AS v(
             plate_no int, color_system text, formula_composition text, quota text, trame text, anilox text
           )
           WHERE p.quotation_code = $1 AND p.line_number = $2 AND p.plate_no = v.plate_no
             AND (p.color_system, p.formula_composition, p.quota, p.trame, p.anilox)
               IS DISTINCT FROM (v.color_system, v.formula_composition, v.quota, v.trame, v.anilox)`,
          [qc, line.lineNumber, JSON.stringify(printPlatesToDb(line.printPlates))]
        ),
      ])
    );
  }
  const sent = new Set(check.detailLines.map((l) => l.lineNumber));
  const saved = changed.length ? await fetchRndLinesForQuotation(qc) : [...current.values()];
  return { lineItems: saved.filter((l) => sent.has(l.lineNumber)) };
}

function printPlatesToDb(plates) {
  return plates.map((plate) => ({
    plate_no: plate.plateNo,
    color_system: plate.colorSystem,
    formula_composition: plate.formulaComposition,
    quota: plate.quota,
    trame: plate.trame,
    anilox: plate.anilox,
  }));
}

/**
 * `PUT /quotations/{code}/executor/consolidation` — EXECUTOR lưu phần chung + mọi dòng trong một lần (QUO-08,
 * cùng khuôn QA/R&D). Thứ tự: cổng trạng thái + task mở (409) → body + tập dòng (400) → ghi.
 * Lưu không kiểm luật nghiệp vụ (chỉ kiểu, độ dài); luật đủ chạy khi Hoàn thành. Ghi đè (null = xóa), chỉ UPDATE
 * dòng `includesExecutorDetail: true` khác DB và phần chung khi khác DB, một transaction. Người lưu sau thắng.
 * Trả `{ consolidation, lineItems }`: phần chung đã lưu + dữ liệu EXECUTOR của các dòng gửi `true`.
 */
async function updateExecutorConsolidation(event, row, body) {
  const gate = await assertRolePayloadEditable(row, "executor_consolidation");
  if (gate) return gate;
  const qc = quotationCode(row);
  const check = assertExecutorSavePayload(body, await fetchLineNumbersOrdered(qc));
  if (check.statusCode) return check;
  const { header, detailLines } = check;

  const [currentLines, currentHeaderRow] = await Promise.all([
    fetchExecutorLinesForQuotation(qc),
    fetchConsolidationRow(row.current_cycle_id),
  ]);
  const current = new Map(currentLines.map((l) => [l.lineNumber, l]));
  const changed = detailLines.filter(
    (line) => executorLineCompareKey(line) !== executorLineCompareKey(current.get(line.lineNumber))
  );
  const headerChanged =
    executorHeaderCompareKey(header) !== executorHeaderCompareKey(mapExecutorConsolidation(currentHeaderRow));

  if (changed.length || headerChanged) {
    await runWithRequestContext(event, (txn) => {
      const stmts = changed.map((line) =>
        txn.query(
          `UPDATE quotation_line_execution SET
             unit_price = $3,
             line_remark = $4,
             executor_rejected = $5,
             executor_rejection_reason = $6,
             updated_at = now()
           WHERE quotation_code = $1 AND line_number = $2`,
          [qc, line.lineNumber, line.unitPrice, line.lineRemark, line.rejected, line.rejectionReason]
        )
      );
      if (headerChanged) {
        stmts.push(
          txn.query(
            `UPDATE quotation_executor_consolidation SET
               delivery_terms = $3,
               consolidation_note = $4,
               payment_terms = $5,
               vat_rate = $6
             WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
            [row.current_cycle_id, qc, header.deliveryTerms, header.consolidationNote, header.paymentTerms, header.vatRate]
          )
        );
      }
      return stmts;
    });
  }

  const sent = new Set(detailLines.map((l) => l.lineNumber));
  const [savedLines, savedHeaderRow] = changed.length || headerChanged
    ? await Promise.all([fetchExecutorLinesForQuotation(qc), fetchConsolidationRow(row.current_cycle_id)])
    : [currentLines, currentHeaderRow];
  return {
    consolidation: mapExecutorConsolidation(savedHeaderRow),
    lineItems: savedLines.filter((l) => sent.has(l.lineNumber)),
  };
}

async function fetchConsolidationRow(cycleId) {
  const result = await query(`SELECT * FROM quotation_executor_consolidation WHERE workflow_cycle_id = $1`, [cycleId]);
  return result.rows[0] || null;
}

function assertDirectorLinesForSubmit(lines, lineNumbers) {
  if (lineNumbers.length === 0) {
    return fail(400, "VALIDATION_ERROR", "Director decision requires at least one line item.");
  }
  if (lines.length !== lineNumbers.length) {
    return fail(400, "VALIDATION_ERROR", "lines length must match quotation line items for this cycle.");
  }
  const need = new Set(lineNumbers);
  const seen = new Set();
  for (const line of lines) {
    if (!need.has(line.lineNumber)) {
      return fail(400, "VALIDATION_ERROR", `lines references unknown lineNumber ${line.lineNumber}.`);
    }
    if (seen.has(line.lineNumber)) {
      return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${line.lineNumber} in lines.`);
    }
    seen.add(line.lineNumber);
  }
  for (const n of need) {
    if (!seen.has(n)) {
      return fail(400, "VALIDATION_ERROR", `lines is missing lineNumber ${n}.`);
    }
  }
  return null;
}

async function directorDecision(event, row, { lines }) {
  const gate = await assertRolePayloadEditable(row, "director_review");
  if (gate) return gate;

  const qc = quotationCode(row);
  const lineNumbers = await fetchLineNumbersOrdered(qc);
  const shapeErr = assertDirectorLinesForSubmit(lines, lineNumbers);
  if (shapeErr) return shapeErr;

  const anyRejected = lines.some((l) => l.decision === "rejected");
  const toStatus = anyRejected ? "rejected" : "approved";
  const firstRejected = lines.find((l) => l.decision === "rejected");
  const actionType = anyRejected ? "reject" : "approve";
  const actionNote = anyRejected
    ? firstRejected?.rejectionReason
    : lines.map((l) => l.approvalNote).find((n) => n && String(n).trim()) || null;

  const { username, role } = getPrincipal(event);
  const cycleId = row.current_cycle_id;

  await runWithRequestContext(event, (txn) => {
    const stmts = lines.map((line) =>
      txn.query(
        `UPDATE quotation_line_director SET
           director_decision = $3::director_decision_enum,
           approval_note = $4,
           rejection_reason = $5,
           decision_at = now(),
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2`,
        [
          qc,
          line.lineNumber,
          line.decision,
          line.decision === "approved" ? line.approvalNote ?? null : null,
          line.decision === "rejected" ? line.rejectionReason : null,
        ]
      )
    );
    stmts.push(
      txn.query(
        `UPDATE quotation_tasks SET task_status = 'completed'::task_status_enum,
           completed_at = now(), sla_completed_at = now()
         WHERE cycle_id = $1 AND task_type = 'director_review'::task_type_enum`,
        [cycleId]
      )
    );
    stmts.push(
      txn.query(
        `UPDATE quotations SET workflow_status = $1::workflow_status_enum,
           business_outcome = CASE WHEN $1::text = 'approved' THEN 'not_updated'::business_outcome_enum ELSE business_outcome END
           WHERE quotation_code = $2 RETURNING quotation_code`,
        [toStatus, qc]
      )
    );
    stmts.push(
      txn.query(
        `INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
         ) VALUES ($1, $2, 'director_review'::workflow_status_enum, $3::workflow_status_enum,
           $4::workflow_action_type_enum, $5, $6, $7)`,
        [qc, cycleId, toStatus, actionType, username, role, actionNote]
      )
    );
    return stmts;
  });

  return buildQuotationDetail(await fetchQuotationRow(qc));
}

module.exports = {
  updateQa,
  updateRnd,
  updateExecutorConsolidation,
  directorDecision,
};