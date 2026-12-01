const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { buildQuotationDetail } = require("./aggregate");
const { applyConsolidationLinePatches } = require("./lineItems");
const { fetchQuotationRow } = require("./access");
const {
  fetchLineNumbersOrdered,
  assertQaLineDataForPut,
  assertRndLineDataForPut,
} = require("./qaRndLinePayload");
const { qaLineUpdateAssignments, qaLineUpdateParams } = require("./qaLineColumns");
const { rndLineUpdateAssignments, rndLineUpdateParams } = require("./rndLineColumns");
const { quotationCode } = require("../lib/quotationKey");
const { assertRolePayloadEditable } = require("./rolePayloadGate");

async function updateQa(event, row, data) {
  const gate = await assertRolePayloadEditable(row, "qa_review");
  if (gate) return gate;
  const qc = quotationCode(row);
  const lineNumbers = await fetchLineNumbersOrdered(qc);
  const check = assertQaLineDataForPut(data.qaLineData, lineNumbers);
  if (check.statusCode) return check;
  const { setSql } = qaLineUpdateAssignments(3);
  await runWithRequestContext(event, (txn) =>
    check.normalized.map((line) =>
      txn.query(
        `UPDATE quotation_line_items_qa SET
           ${setSql},
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2`,
        [qc, line.lineNumber, ...qaLineUpdateParams(line)]
      )
    )
  );
  return buildQuotationDetail(await fetchQuotationRow(qc));
}

async function updateRnd(event, row, data) {
  const gate = await assertRolePayloadEditable(row, "rnd_review");
  if (gate) return gate;
  const qc = quotationCode(row);
  const lineNumbers = await fetchLineNumbersOrdered(qc);
  const check = assertRndLineDataForPut(data.rndLineData, lineNumbers);
  if (check.statusCode) return check;
  const { setSql: rndSetSql } = rndLineUpdateAssignments(3);
  await runWithRequestContext(event, (txn) =>
    check.normalized.map((line) =>
      txn.query(
        `UPDATE quotation_line_items_rnd SET
           ${rndSetSql},
           updated_at = now()
         WHERE quotation_code = $1 AND line_number = $2`,
        [qc, line.lineNumber, ...rndLineUpdateParams(line)]
      )
    )
  );
  return buildQuotationDetail(await fetchQuotationRow(qc));
}

async function updateExecutorIntake() {
  return fail(403, "FORBIDDEN", "Executor intake is no longer supported.");
}

async function updateExecutorConsolidation(event, row, data) {
  const gate = await assertRolePayloadEditable(row, "executor_consolidation");
  if (gate) return gate;
  const qc = quotationCode(row);
  await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotation_executor_consolidation SET
         delivery_terms = COALESCE($3, delivery_terms),
         consolidation_note = COALESCE($4, consolidation_note)
       WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
      [row.current_cycle_id, qc, data.deliveryTerms, data.consolidationNote]
    ),
  ]);
  if (data.lineItems !== undefined) {
    const patchErr = await applyConsolidationLinePatches(event, qc, data.lineItems);
    if (patchErr) return patchErr;
  }
  return buildQuotationDetail(await fetchQuotationRow(qc));
}

async function updateAccounting(event, row, data) {
  const gate = await assertRolePayloadEditable(row, "accounting_review");
  if (gate) return gate;
  const qc = quotationCode(row);
  await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotation_accounting_data SET
         payment_terms = COALESCE($3, payment_terms),
         vat_rate = COALESCE($4, vat_rate),
         financial_adjustment = COALESCE($5, financial_adjustment),
         final_quotation_value = COALESCE($6, final_quotation_value),
         accounting_note = COALESCE($7, accounting_note)
       WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
      [
        row.current_cycle_id,
        qc,
        data.paymentTerms,
        data.vatRate,
        data.financialAdjustment,
        data.finalQuotationValue,
        data.accountingNote,
      ]
    ),
  ]);
  return buildQuotationDetail(await fetchQuotationRow(qc));
}

async function getDevelopmentMinutesRow(cycleId) {
  const result = await query(
    `SELECT * FROM quotation_development_minutes WHERE workflow_cycle_id = $1`,
    [cycleId]
  );
  return result.rows[0] || null;
}

async function updateDevelopmentMinutes(event, row, data) {
  const gate = await assertRolePayloadEditable(row, "rnd_review");
  if (gate) return gate;
  const qc = quotationCode(row);
  const payloadJson = data.payload === undefined ? null : JSON.stringify(data.payload);
  await runWithRequestContext(event, (txn) => [
    txn.query(
      `INSERT INTO quotation_development_minutes (
         workflow_cycle_id, quotation_code, meeting_place, meeting_date, payload
       ) VALUES ($1, $2, $3, $4::date, COALESCE($5::jsonb, '{}'::jsonb))
       ON CONFLICT (workflow_cycle_id) DO UPDATE SET
         meeting_place = COALESCE($3, quotation_development_minutes.meeting_place),
         meeting_date = COALESCE($4::date, quotation_development_minutes.meeting_date),
         payload = CASE
           WHEN $5::jsonb IS NULL THEN quotation_development_minutes.payload
           ELSE COALESCE(quotation_development_minutes.payload, '{}'::jsonb) || $5::jsonb
         END,
         updated_at = now()`,
      [row.current_cycle_id, qc, data.meetingPlace, data.meetingDate, payloadJson]
    ),
  ]);
  return buildQuotationDetail(await fetchQuotationRow(qc));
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
  getDevelopmentMinutesRow,
  updateDevelopmentMinutes,
  updateExecutorIntake,
  updateExecutorConsolidation,
  updateAccounting,
  directorDecision,
};