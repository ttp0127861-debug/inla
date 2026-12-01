const { mapQaLineRowFromDb, QA_LINE_COLUMN_MAP } = require("./qaLineColumns");
const { mapRndLineRowFromDb, RND_LINE_COLUMN_MAP } = require("./rndLineColumns");
const { mapLineItemAggregateFromDb } = require("./lineItemBm02");

function mapCycle(row) {
  if (!row || !row.id) return null;
  return {
    id: row.id,
    quotationId: row.quotation_code ?? row.quotation_id,
    cycleNumber: row.cycle_number,
    cycleType: row.cycle_type,
    resubmitReason: row.resubmit_reason,
    submittedAt: row.submitted_at,
    submittedBy: row.submitted_by,
    endedAt: row.ended_at,
    createdAt: row.created_at,
  };
}

/** GET /quotations — `quotations` row + `customerName` from living customer or header image. */
function mapQuotationTableRow(row) {
  if (!row) return null;
  const mapped = {
    code: row.quotation_code ?? row.code,
    customerName: row.customer_name ?? null,
    salesOwnerUsername: row.sales_owner_username,
    customerId: row.customer_id ?? null,
    contactId: row.contact_id ?? null,
    customerSnapshotId: row.customer_snapshot_id ?? null,
    contactSnapshotId: row.contact_snapshot_id ?? null,
    workflowStatus: row.workflow_status,
    businessOutcome: row.business_outcome,
    createdAt: row.created_at,
    createdBy: row.created_by ?? null,
    cancelledAt: row.cancelled_at ?? null,
    cancelledBy: row.cancelled_by ?? null,
  };
  return mapped;
}

function numOrNull(value) {
  return value != null ? Number(value) : null;
}

function intOrNull(value) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** `paper_structure_1`…`_7` on `quotation_line_items_sales` (migration 039). */
function mapPaperStructureFields(row) {
  const fields = {};
  for (let i = 1; i <= 7; i += 1) {
    fields[`paperStructure${i}`] = row?.[`paper_structure_${i}`] ?? null;
  }
  return fields;
}

/** GET `.../line-items/{lineNumber}/sales` — row from `quotation_line_items_sales` only. */
function mapLineItemSalesRow(row, lineNumberFallback) {
  const lineNumber = row?.line_number ?? lineNumberFallback;
  if (!row) {
    return {
      lineNumber,
      boxCategory: null,
      boxStyle: null,
      ...mapPaperStructureFields(null),
      burstWithDriverNote: null,
      compressionStrengthNote: null,
      productWeightG: null,
      printColorCount: null,
      inkCoverageBand: null,
      moistureResistance: null,
      moistureResistanceTc: null,
      laminationKind: null,
      laminationSpec: null,
      outerCoating: null,
      outerCoatingSpec: null,
      unitsPerBundle: null,
      bundlesPerPallet: null,
      palletStackStrapped: null,
      palletStackUnstrapped: null,
      palletColumnStrap: null,
      shrinkWrap: null,
      noShrinkWrap: null,
      deliveryLocation: null,
      salesLineNote: null,
    };
  }
  return {
    lineNumber,
    boxCategory: row.box_category ?? null,
    boxStyle: row.box_style ?? null,
    ...mapPaperStructureFields(row),
    burstWithDriverNote: row.burst_with_driver_note ?? null,
    compressionStrengthNote: row.compression_strength_note ?? null,
    productWeightG: intOrNull(row.product_weight_g),
    printColorCount: intOrNull(row.print_color_count),
    inkCoverageBand: row.ink_coverage_band ?? null,
    moistureResistance: row.moisture_resistance ?? null,
    moistureResistanceTc: numOrNull(row.moisture_resistance_tc),
    laminationKind: row.lamination_kind ?? null,
    laminationSpec: row.lamination_spec ?? null,
    outerCoating: row.outer_coating ?? null,
    outerCoatingSpec: row.outer_coating_spec ?? null,
    unitsPerBundle: intOrNull(row.units_per_bundle),
    bundlesPerPallet: intOrNull(row.bundles_per_pallet),
    palletStackStrapped: row.pallet_stack_strapped ?? null,
    palletStackUnstrapped: row.pallet_stack_unstrapped ?? null,
    palletColumnStrap: row.pallet_column_strap ?? null,
    shrinkWrap: row.shrink_wrap ?? null,
    noShrinkWrap: row.no_shrink_wrap ?? null,
    deliveryLocation: row.delivery_location ?? null,
    salesLineNote: row.sales_line_note ?? null,
  };
}

/** GET `/quotations/{code}` landing — summary columns on `quotation_line_items` only. */
function mapLineItemSummaryRow(row) {
  if (!row) return null;
  return {
    lineNumber: row.line_number,
    fgCode: row.code ?? null,
    itemName: row.item_name,
    fluteType: row.flute_type,
    quantity: intOrNull(row.quantity),
    quantityUnit: row.quantity_unit ?? "/đơn hàng",
    productionVolume: intOrNull(row.production_volume),
    productionVolumeUnit: row.production_volume_unit ?? null,
    innerLengthMm: numOrNull(row.inner_length_mm),
    innerWidthMm: numOrNull(row.inner_width_mm),
    innerHeightMm: numOrNull(row.inner_height_mm),
    outerLengthMm: numOrNull(row.outer_length_mm),
    outerWidthMm: numOrNull(row.outer_width_mm),
    outerHeightMm: numOrNull(row.outer_height_mm),
    layerCount: intOrNull(row.layer_count),
  };
}

function mapQuotation(row) {
  if (!row) return null;
  const code = row.quotation_code ?? row.code;
  const mapped = {
    code,
    salesOwnerUsername: row.sales_owner_username,
    customerId: row.customer_id ?? undefined,
    customerCode: row.customer_code ?? undefined,
    customerName: row.customer_name ?? undefined,
    contactId: row.contact_id ?? undefined,
    contactFullName: row.contact_full_name ?? undefined,
    customerSnapshotId: row.customer_snapshot_id ?? undefined,
    contactSnapshotId: row.contact_snapshot_id ?? undefined,
    clonedFromSnapshotId: row.cloned_from_snapshot_id ?? undefined,
    workflowStatus: row.workflow_status,
    businessOutcome: row.business_outcome,
    currentCycleId: row.current_cycle_id,
    currentCycleNumber: row.cycle_number ?? undefined,
    currentCycleType: row.cycle_type ?? undefined,
    createdAt: row.created_at,
    createdBy: row.created_by ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    cancelledBy: row.cancelled_by ?? undefined,
    finalQuotationValue:
      row.accounting_final_quotation_value != null
        ? Number(row.accounting_final_quotation_value)
        : undefined,
  };
  if (row.id != null) mapped.id = row.id;
  return mapped;
}

function mapSalesData(row) {
  if (!row) return null;
  return {
    salesNote: row.sales_note,
    boxType: row.box_type,
    lengthMm: row.length_mm != null ? Number(row.length_mm) : null,
    widthMm: row.width_mm != null ? Number(row.width_mm) : null,
    heightMm: row.height_mm != null ? Number(row.height_mm) : null,
    dimensionType: row.dimension_type,
    material: row.material,
    layerCount: row.layer_count,
    fluteType: row.flute_type,
    productLoadKg: row.product_load_kg != null ? Number(row.product_load_kg) : null,
    printingDescription: row.printing_description,
    printColorCount: row.print_color_count,
    printSideCount: row.print_side_count,
    quantityPieces: row.quantity_pieces,
    deliveryLocation: row.delivery_location,
    desiredDeliveryTime: row.desired_delivery_time,
    additionalRequirements: row.additional_requirements,
    updatedAt: row.updated_at,
  };
}

/** GET `.../line-items/{lineNumber}/qa` — row from `quotation_line_items_qa` only. */
function mapLineItemQaRow(row, lineNumberFallback) {
  const lineNumber = row?.line_number ?? lineNumberFallback;
  if (!row) {
    const empty = { lineNumber };
    for (const [apiKey] of QA_LINE_COLUMN_MAP) {
      empty[apiKey] = apiKey === "runPaperStructures" ? null : null;
    }
    return empty;
  }
  return mapQaLineRowFromDb(row);
}

/** GET `.../line-items/{lineNumber}/rnd` — scalars from `quotation_line_items_rnd` only. */
function mapLineItemRndRow(row, lineNumberFallback) {
  const lineNumber = row?.line_number ?? lineNumberFallback;
  if (!row) {
    const empty = { lineNumber };
    for (const [apiKey] of RND_LINE_COLUMN_MAP) {
      empty[apiKey] = null;
    }
    return empty;
  }
  return mapRndLineRowFromDb(row);
}

function mapQaLineRow(row) {
  return mapQaLineRowFromDb(row);
}

function mapRndLineRow(row) {
  return mapRndLineRowFromDb(row);
}

function mapDirectorLineRow(row) {
  return {
    lineNumber: row.line_number,
    directorDecision: row.director_decision ?? null,
    approvalNote: row.approval_note ?? null,
    rejectionReason: row.rejection_reason ?? null,
    decisionAt: row.decision_at ?? null,
  };
}

function mapQaData(rows) {
  if (!rows?.length) return { qaLineData: [] };
  return { qaLineData: rows.map(mapQaLineRow) };
}

function mapRndData(rows) {
  if (!rows?.length) return { rndLineData: [] };
  return { rndLineData: rows.map(mapRndLineRow) };
}

function mapDirectorData(rows) {
  if (!rows?.length) return { directorLineData: [] };
  return { directorLineData: rows.map(mapDirectorLineRow) };
}

function formatIsoDate(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  return text.length >= 10 ? text.slice(0, 10) : text;
}

function mapDevelopmentMinutes(row) {
  if (!row) return null;
  const stored = row.payload && typeof row.payload === "object" ? row.payload : {};
  const flat = { ...stored };
  if (row.meeting_place != null) flat.meetingPlace = row.meeting_place;
  if (row.meeting_date != null) flat.meetingDate = formatIsoDate(row.meeting_date);
  delete flat.payload;
  delete flat.updatedAt;
  return flat;
}

function mapExecutorIntake(row) {
  if (!row) return null;
  return { intakeNote: row.intake_note };
}

function mapExecutorConsolidation(row) {
  if (!row) return null;
  return {
    deliveryTerms: row.delivery_terms,
    consolidationNote: row.consolidation_note,
  };
}

function mapLineItem(row) {
  return mapLineItemAggregateFromDb(row);
}

function mapAccounting(row) {
  if (!row) return null;
  return {
    paymentTerms: row.payment_terms,
    vatRate: row.vat_rate != null ? Number(row.vat_rate) : 10,
    financialAdjustment: row.financial_adjustment,
    finalQuotationValue: row.final_quotation_value != null ? Number(row.final_quotation_value) : null,
    accountingNote: row.accounting_note,
  };
}


function mapTask(row) {
  if (!row) return null;
  return {
    id: row.id,
    quotationId: row.quotation_code ?? row.quotation_id,
    cycleId: row.cycle_id,
    taskType: row.task_type,
    taskStatus: row.task_status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    slaStartedAt: row.sla_started_at,
    slaDeadlineAt: row.sla_deadline_at,
    slaCompletedAt: row.sla_completed_at,
    slaDurationHours: row.sla_duration_hours != null ? Number(row.sla_duration_hours) : null,
    slaAlertState: row.sla_alert_state,
  };
}

function mapAttachment(row) {
  if (!row) return null;
  const fileName = row.attachment ?? row.file_name;
  const storageKey = row.object_key ?? row.storage_key;
  const ext = fileName?.includes(".") ? fileName.split(".").pop().toLowerCase() : null;
  const id =
    row.id ??
    (row.line_number != null && row.section && fileName
      ? `${row.line_number}:${row.section}:${fileName}`
      : null);
  return {
    id,
    quotationId: row.quotation_code ?? row.quotation_id,
    lineNumber: row.line_number,
    section: row.section,
    fileName,
    fileExtension: row.file_extension ?? ext,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    storageKey,
    uploadedBy: row.uploaded_by,
    uploadedByRole: row.uploaded_by_role ?? undefined,
    uploadedAt: row.uploaded_at,
    sourceAttachmentId: row.source_attachment_id ?? undefined,
    deletedAt: row.deleted_at,
  };
}

function mapWorkflowEvent(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    quotationId: row.quotation_code ?? row.quotation_id,
    cycleId: row.cycle_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    actionType: row.action_type,
    actorUsername: row.actor_username,
    actorRole: row.actor_role,
    actionAt: row.action_at,
    actionNote: row.action_note,
  };
}

function mapRevision(row) {
  if (!row) return null;
  return {
    id: row.id,
    quotationId: row.quotation_code ?? row.quotation_id,
    cycleId: row.cycle_id,
    revisionNumber: row.revision_number,
    revisionCode: row.revision_code,
    createdAt: row.created_at,
    createdBy: row.created_by,
  };
}

function mapAuditEvent(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    occurredAt: row.occurred_at,
    actorUsername: row.actor_username,
    actorRole: row.actor_role,
    requestId: row.request_id,
    tableName: row.table_name,
    operation: row.operation,
    entityId: row.entity_id,
    quotationId: row.quotation_code ?? row.quotation_id ?? null,
    quotationCode: row.quotation_code ?? null,
    action: row.action,
    oldData: row.old_data,
    newData: row.new_data,
  };
}

function mapCustomerSnapshot(row) {
  if (!row) return null;
  return {
    customerType: row.customer_type,
    customerCode: row.customer_code,
    customerName: row.customer_name,
    taxId: row.tax_id,
    phone: row.phone,
    email: row.email,
    addressLine: row.address_line,
    province: row.province,
    contactId: row.contact_id,
    contactFullName: row.contact_full_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    contactJobTitle: row.contact_job_title,
    createdAt: row.created_at,
  };
}

module.exports = {
  mapQuotationTableRow,
  mapLineItemSummaryRow,
  mapLineItemSalesRow,
  mapLineItemQaRow,
  mapLineItemRndRow,
  mapQuotation,
  mapCycle,
  mapSalesData,
  mapQaData,
  mapRndData,
  mapDevelopmentMinutes,
  mapExecutorIntake,
  mapExecutorConsolidation,
  mapLineItem,
  mapAccounting,
  mapDirectorData,
  mapQaLineRow,
  mapRndLineRow,
  mapDirectorLineRow,
  mapTask,
  mapAttachment,
  mapWorkflowEvent,
  mapRevision,
  mapAuditEvent,
  mapCustomerSnapshot,
};
