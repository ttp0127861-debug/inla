import type {
  BusinessOutcome,
  CustomerSnapshot,
  CycleType,
  ExecutorConsolidationData,
  LineClosingData,
  LineItemFlatView,
  QaData,
  Quotation,
  QuotationDetailLineItem,
  QuotationAttachment,
  QuotationDetailResponse,
  QuotationLineItem,
  QuotationLineItemSales,
  QuotationLineItemSummary,
  QuotationTask,
  RndData,
  SalesData,
  WorkflowCycle,
  WorkflowStatus,
} from "../api/quotations";

/** OpenAPI `QuotationTableRow` — items in `GET /quotations` (`QuotationTableListResponse`). */
export type QuotationTableRow = {
  code: string;
  salesOwnerUsername: string;
  customerId: string | null;
  contactId: string | null;
  customerSnapshotId: string | null;
  contactSnapshotId: string | null;
  clonedFromSnapshotId: string | null;
  clonedFromCode?: string | null;
  workflowStatus: WorkflowStatus;
  businessOutcome: BusinessOutcome;
  currentCycleId: string | null;
  createdAt: string;
  createdBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  customerName: string | null;
  /** Not returned by `GET /quotations` in OpenAPI; mapped when present on payload. */
  currentCycleType?: CycleType;
};

export type QuotationTableListResponse = {
  quotations: QuotationTableRow[];
  page: number;
  pageSize: number;
  total: number;
};

type JsonRecord = Record<string, unknown>;

function asRecord(raw: unknown): JsonRecord {
  return raw && typeof raw === "object" ? (raw as JsonRecord) : {};
}

function pickString(raw: JsonRecord, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function pickNullableString(raw: JsonRecord, ...keys: string[]): string | null {
  for (const key of keys) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null) return null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed || null;
    }
  }
  return null;
}

function pickUuidOrNull(raw: JsonRecord, ...keys: string[]): string | null {
  for (const key of keys) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null || value === undefined) return null;
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function pickNullableNumber(raw: JsonRecord, ...keys: string[]): number | null {
  for (const key of keys) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null) return null;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value.replace(/,/g, "."));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function pickInt(raw: JsonRecord, keys: readonly string[], fallback = 0): number {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
    if (typeof value === "string" && value.trim()) {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function pickNullableBool(raw: JsonRecord, ...keys: string[]): boolean | null {
  for (const key of keys) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null) return null;
    if (typeof value === "boolean") return value;
  }
  return null;
}

/** Display label for list/detail rows — OpenAPI `customerName` on table row or snapshot on detail. */
export function quotationDisplayCustomerName(row: {
  customerName?: string | null;
  customerSnapshot?: CustomerSnapshot | null;
}): string {
  const direct = typeof row.customerName === "string" ? row.customerName.trim() : "";
  if (direct) return direct;
  const fromSnapshot = row.customerSnapshot?.customerName?.trim();
  if (fromSnapshot) return fromSnapshot;
  return "—";
}

/** Normalize `GET /quotations` list item (camelCase per spec; tolerates legacy snake_case). */
export function mapQuotationTableRowFromApi(raw: unknown): QuotationTableRow {
  const r = asRecord(raw);
  const code = pickString(r, "code", "quotation_code") ?? "";
  return {
    code,
    salesOwnerUsername: pickString(r, "salesOwnerUsername", "sales_owner_username") ?? "",
    customerId: pickUuidOrNull(r, "customerId", "customer_id"),
    contactId: pickUuidOrNull(r, "contactId", "contact_id"),
    customerSnapshotId: pickUuidOrNull(r, "customerSnapshotId", "customer_snapshot_id"),
    contactSnapshotId: pickUuidOrNull(r, "contactSnapshotId", "contact_snapshot_id"),
    clonedFromSnapshotId: pickUuidOrNull(r, "clonedFromSnapshotId", "cloned_from_snapshot_id"),
    clonedFromCode: pickString(r, "clonedFromCode", "cloned_from_code") ?? null,
    workflowStatus: (pickString(r, "workflowStatus", "workflow_status") ?? "draft") as WorkflowStatus,
    businessOutcome: (pickString(r, "businessOutcome", "business_outcome") ?? "not_updated") as BusinessOutcome,
    currentCycleId: pickUuidOrNull(r, "currentCycleId", "current_cycle_id"),
    createdAt: pickString(r, "createdAt", "created_at") ?? "",
    createdBy: pickNullableString(r, "createdBy", "created_by"),
    cancelledAt: pickNullableString(r, "cancelledAt", "cancelled_at"),
    cancelledBy: pickNullableString(r, "cancelledBy", "cancelled_by"),
    customerName: pickNullableString(r, "customerName", "customer_name"),
    currentCycleType: (pickString(r, "currentCycleType", "cycle_type") ?? undefined) as CycleType | undefined,
  };
}

export function mapQuotationTableListResponse(raw: unknown): QuotationTableListResponse {
  const r = asRecord(raw);
  const quotations = Array.isArray(r.quotations) ? r.quotations.map(mapQuotationTableRowFromApi) : [];
  return {
    quotations,
    page: Number(r.page ?? 1),
    pageSize: Number(r.pageSize ?? r.page_size ?? 20),
    total: Number(r.total ?? 0),
  };
}

/** Normalize full `Quotation` payloads (`GET /quotations/{code}`, task inbox nested quotation, …). */
export function mapQuotationFromApi(raw: unknown): Quotation {
  const r = asRecord(raw);
  const table = mapQuotationTableRowFromApi(r);
  return {
    id: pickString(r, "id") ?? table.code,
    code: table.code,
    salesOwnerUsername: table.salesOwnerUsername,
    customerId: table.customerId,
    customerCode: pickString(r, "customerCode", "customer_code"),
    customerName: table.customerName ?? undefined,
    contactId: table.contactId,
    contactFullName: pickString(r, "contactFullName", "contact_full_name") ?? undefined,
    customerSnapshotId: table.customerSnapshotId,
    contactSnapshotId: table.contactSnapshotId,
    clonedFromSnapshotId: table.clonedFromSnapshotId,
    clonedFromCode: table.clonedFromCode ?? null,
    workflowStatus: table.workflowStatus,
    businessOutcome: table.businessOutcome,
    currentCycleId: table.currentCycleId,
    currentCycleNumber:
      typeof r.currentCycleNumber === "number"
        ? r.currentCycleNumber
        : typeof r.cycle_number === "number"
          ? r.cycle_number
          : undefined,
    currentCycleType: (pickString(r, "currentCycleType", "cycle_type") ?? undefined) as CycleType | undefined,
    createdAt: table.createdAt,
    createdBy: table.createdBy,
    cancelledAt: table.cancelledAt,
    cancelledBy: table.cancelledBy,
    businessOutcomeReason: pickString(r, "businessOutcomeReason", "business_outcome_reason") ?? undefined,
    lostReason: pickString(r, "lostReason", "lost_reason") ?? undefined,
  };
}

/** One attachment of a sales line (`Attachment` in OpenAPI); non-object entries are dropped. */
function mapAttachmentFromApi(raw: unknown): QuotationAttachment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as JsonRecord;
  const size = r.fileSizeBytes;
  return {
    id: pickString(r, "id") ?? "",
    quotationId: pickString(r, "quotationId") ?? "",
    cycleId: pickString(r, "cycleId") ?? "",
    section: (pickString(r, "section") ?? "sales") as QuotationAttachment["section"],
    fileName: pickString(r, "fileName") ?? "",
    fileExtension: pickString(r, "fileExtension") ?? "",
    mimeType: pickString(r, "mimeType") ?? "",
    fileSizeBytes: typeof size === "number" && Number.isFinite(size) ? size : 0,
    storageKey: pickString(r, "storageKey") ?? "",
    uploadedBy: pickString(r, "uploadedBy") ?? "",
    uploadedByRole: pickString(r, "uploadedByRole") ?? "",
    uploadedAt: pickString(r, "uploadedAt") ?? "",
    deletedAt: typeof r.deletedAt === "string" ? r.deletedAt : null,
  };
}

/** `GET .../line-items/{lineNumber}/sales`. */
export function mapQuotationLineItemSalesFromApi(raw: unknown): QuotationLineItemSales {
  const r = asRecord(raw);
  return {
    lineNumber: pickInt(r, ["lineNumber", "line_number"], 1),
    attachments: Array.isArray(r.attachments)
      ? r.attachments.map(mapAttachmentFromApi).filter((a): a is QuotationAttachment => a !== null)
      : [],
    boxCategory: pickNullableString(r, "boxCategory", "box_category"),
    boxStyle: pickNullableString(r, "boxStyle", "box_style"),
    paperStructure1: pickNullableString(r, "paperStructure1", "paper_structure_1"),
    paperStructure2: pickNullableString(r, "paperStructure2", "paper_structure_2"),
    paperStructure3: pickNullableString(r, "paperStructure3", "paper_structure_3"),
    paperStructure4: pickNullableString(r, "paperStructure4", "paper_structure_4"),
    paperStructure5: pickNullableString(r, "paperStructure5", "paper_structure_5"),
    paperStructure6: pickNullableString(r, "paperStructure6", "paper_structure_6"),
    paperStructure7: pickNullableString(r, "paperStructure7", "paper_structure_7"),
    burstWithDriverNote: pickNullableString(r, "burstWithDriverNote", "burst_with_driver_note"),
    compressionStrengthNote: pickNullableString(r, "compressionStrengthNote", "compression_strength_note"),
    productWeightG: pickNullableNumber(r, "productWeightG", "product_weight_g"),
    printColorCount: pickNullableNumber(r, "printColorCount", "print_color_count"),
    inkCoverageBand: pickNullableString(r, "inkCoverageBand", "ink_coverage_band"),
    moistureResistance: pickNullableString(r, "moistureResistance", "moisture_resistance"),
    moistureResistanceTc: pickNullableNumber(r, "moistureResistanceTc", "moisture_resistance_tc"),
    laminationKind: pickNullableString(r, "laminationKind", "lamination_kind"),
    laminationSpec: pickNullableString(r, "laminationSpec", "lamination_spec"),
    outerCoating: pickNullableString(r, "outerCoating", "outer_coating"),
    outerCoatingSpec: pickNullableString(r, "outerCoatingSpec", "outer_coating_spec"),
    unitsPerBundle: pickNullableNumber(r, "unitsPerBundle", "units_per_bundle"),
    bundlesPerPallet: pickNullableNumber(r, "bundlesPerPallet", "bundles_per_pallet"),
    palletStackStrapped: pickNullableBool(r, "palletStackStrapped", "pallet_stack_strapped"),
    palletStackUnstrapped: pickNullableBool(r, "palletStackUnstrapped", "pallet_stack_unstrapped"),
    palletColumnStrap: pickNullableBool(r, "palletColumnStrap", "pallet_column_strap"),
    shrinkWrap: pickNullableBool(r, "shrinkWrap", "shrink_wrap"),
    noShrinkWrap: pickNullableBool(r, "noShrinkWrap", "no_shrink_wrap"),
    deliveryLocation: pickNullableString(r, "deliveryLocation", "delivery_location"),
    salesLineNote: pickNullableString(r, "salesLineNote", "sales_line_note"),
  };
}

/** `GET /quotations/{code}` landing rows (`QuotationLineItemSummary`). */
export function mapLineItemSummaryFromApi(raw: unknown): QuotationLineItemSummary {
  const r = asRecord(raw);
  return {
    lineNumber: pickInt(r, ["lineNumber", "line_number"], 1),
    itemName: pickString(r, "itemName", "item_name") ?? "",
    fluteType: pickString(r, "fluteType", "flute_type") ?? "",
    // Nháp để trống SL → null; SL = 0 đã lưu trên nháp giữ 0 (không đổi qua lại giữa trống và 0).
    quantity: pickNullableNumber(r, "quantity"),
    quantityUnit: pickNullableString(r, "quantityUnit", "quantity_unit"),
    productionVolume: pickNullableNumber(r, "productionVolume", "production_volume"),
    productionVolumeUnit: pickNullableString(r, "productionVolumeUnit", "production_volume_unit"),
    innerLengthMm: pickNullableNumber(r, "innerLengthMm", "inner_length_mm"),
    innerWidthMm: pickNullableNumber(r, "innerWidthMm", "inner_width_mm"),
    innerHeightMm: pickNullableNumber(r, "innerHeightMm", "inner_height_mm"),
    outerLengthMm: pickNullableNumber(r, "outerLengthMm", "outer_length_mm"),
    outerWidthMm: pickNullableNumber(r, "outerWidthMm", "outer_width_mm"),
    outerHeightMm: pickNullableNumber(r, "outerHeightMm", "outer_height_mm"),
    layerCount: pickNullableNumber(r, "layerCount", "layer_count"),
    boxCategory: pickNullableString(r, "boxCategory", "box_category"),
    boxStyle: pickNullableString(r, "boxStyle", "box_style"),
    closingData: mapLineClosingDataFromApi(r.closingData ?? r.closing_data),
    printingPlateCost: pickNullableNumber(r, "printingPlateCost", "printing_plate_cost"),
    dieCost: pickNullableNumber(r, "dieCost", "die_cost"),
  };
}

function mapLineClosingDataFromApi(raw: unknown): LineClosingData | null {
  if (raw == null || typeof raw !== "object") return null;
  const r = asRecord(raw);
  return {
    unitPrice: pickNullableNumber(r, "unitPrice", "unit_price"),
    executorRejected: pickNullableBool(r, "executorRejected", "executor_rejected") === true,
    executorRejectionReason: pickNullableString(r, "executorRejectionReason", "executor_rejection_reason"),
    lineRemark: pickNullableString(r, "lineRemark", "line_remark"),
    won: pickNullableBool(r, "won"),
    actualUnitPrice: pickNullableNumber(r, "actualUnitPrice", "actual_unit_price"),
    lostReason: pickNullableString(r, "lostReason", "lost_reason"),
  };
}

function mapQuotationDetailLineItemFromApi(raw: unknown): QuotationDetailLineItem {
  const r = asRecord(raw);
  if (r.salesData != null && typeof r.salesData === "object") {
    return raw as QuotationLineItem;
  }
  return mapLineItemSummaryFromApi(raw) as LineItemFlatView;
}

function mapCustomerSnapshotFromApi(raw: unknown): CustomerSnapshot | null {
  const r = asRecord(raw);
  if (!Object.keys(r).length) return null;
  return {
    customerType: pickString(r, "customerType", "customer_type"),
    customerCode: pickString(r, "customerCode", "customer_code"),
    customerName: pickString(r, "customerName", "customer_name"),
    taxId: pickString(r, "taxId", "tax_id"),
    phone: pickString(r, "phone"),
    email: pickString(r, "email"),
    addressLine: pickString(r, "addressLine", "address_line"),
    province: pickString(r, "province"),
    contactId: pickUuidOrNull(r, "contactId", "contact_id"),
    contactFullName: pickString(r, "contactFullName", "contact_full_name") ?? undefined,
  };
}

/** Normalize GET landing (`QuotationLandingResponse`) and full mutate/detail payloads. */
export function mapQuotationDetailResponse(raw: unknown): QuotationDetailResponse {
  const r = asRecord(raw);
  const quotationRaw = r.quotation != null ? r.quotation : r;
  const tasks = Array.isArray(r.tasks) ? (r.tasks as QuotationTask[]) : [];
  const lineItemsRaw = r.lineItems ?? r.line_items;
  const lineItems = Array.isArray(lineItemsRaw)
    ? lineItemsRaw.map(mapQuotationDetailLineItemFromApi)
    : undefined;
  return {
    quotation: mapQuotationFromApi(quotationRaw),
    ...(r.resubmitReason !== undefined ? { resubmitReason: r.resubmitReason as string | null } : {}),
    currentCycle: (r.currentCycle as WorkflowCycle | null) ?? (r.current_cycle as WorkflowCycle | null) ?? null,
    salesData: (r.salesData as SalesData | null) ?? (r.sales_data as SalesData | null) ?? null,
    qaData: (r.qaData as QaData | null) ?? (r.qa_data as QaData | null) ?? null,
    rndData: (r.rndData as RndData | null) ?? (r.rnd_data as RndData | null) ?? null,
    executorConsolidation:
      (r.executorConsolidation as ExecutorConsolidationData | null) ??
      (r.executor_consolidation as ExecutorConsolidationData | null) ??
      null,
    customerSnapshot: mapCustomerSnapshotFromApi(r.customerSnapshot ?? r.customer_snapshot),
    lineItems,
    tasks,
    ...(Array.isArray(r.taskHistory)
      ? { taskHistory: r.taskHistory as QuotationDetailResponse["taskHistory"] }
      : {}),
  };
}