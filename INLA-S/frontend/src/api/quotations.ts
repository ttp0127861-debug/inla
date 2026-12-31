import { lineItemFieldLabel } from "../lib/bm02LineItems";
import { sanitizeStorageFileName, quotationAttachmentStorageKey } from "../lib/storageKey";
import { putObjectToS3 } from "./storage";
import { apiJsonRequest, HttpRequestError, type ApiJsonRequestOptions } from "./http";
import {
  mapQuotationDetailResponse,
  mapQuotationFromApi,
  mapQuotationLineItemSalesFromApi,
  mapQuotationTableListResponse,
  type QuotationTableListResponse,
} from "../lib/quotationMappers";

export type { QuotationTableListResponse, QuotationTableRow } from "../lib/quotationMappers";

export type WorkflowStatus =
  | "draft"
  | "cancelled"
  | "qa_rnd_review"
  | "executor_consolidation"
  | "approved"
  | "rejected"
  | "closed";

/** QUO-13 (`059`): `won` / `lost` khi Sales chốt báo giá approved; không còn `sent_to_customer`. */
export type BusinessOutcome = "not_updated" | "won" | "lost";
export type CycleType = "new" | "re_submit";
export type DimensionType = "inner" | "outer";

/** `sales_draft` (`061`): task «Soạn nháp» của Sales, không SLA; mở khi tạo nháp, đóng khi submit. */
export type TaskType = "qa_rnd_review" | "executor_consolidation" | "sales_closing" | "sales_draft";

export type TaskStatus = "pending" | "in_progress" | "completed" | "skipped";

export type AttachmentSection =
  | "sales"
  | "qa"
  | "rnd"
  | "executor_consolidation";

export type Quotation = {
  id: string;
  code: string;
  salesOwnerUsername: string;
  customerId: string | null;
  customerCode?: string;
  customerName?: string;
  contactId: string | null;
  contactFullName?: string;
  customerSnapshotId: string | null;
  contactSnapshotId: string | null;
  clonedFromSnapshotId: string | null;
  /** Mã báo giá nguồn của bản sao (UI hiện mã này, không hiện UUID). */
  clonedFromCode?: string | null;
  workflowStatus: WorkflowStatus;
  businessOutcome: BusinessOutcome;
  currentCycleId: string | null;
  currentCycleNumber?: number;
  currentCycleType?: CycleType;
  createdAt: string;
  createdBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  /** TODO: backend — lý do Lost khi có contract / list response. */
  businessOutcomeReason?: string | null;
  lostReason?: string | null;
};

export type TaskInboxApiSlaState = "overdue" | "warning" | "normal";

/** Query values accepted by `listTaskInbox` (aliases map to OpenAPI enum). */
export type TaskInboxSlaQuery =
  | TaskInboxApiSlaState
  | "on_track"
  | "due_soon";

export type TaskInboxItem = {
  quotation: Quotation;
  /** `null` chỉ với ACCOUNTING, DIRECTOR, ADMIN khi vòng hiện tại của báo giá chưa có task. */
  task: QuotationTask | null;
};

export type TaskInboxResponse = {
  tasks: TaskInboxItem[];
  total: number;
  page: number;
  pageSize: number;
};

export type ListTaskInboxParams = {
  slaAlertState?: TaskInboxSlaQuery;
  page?: number;
  pageSize?: number;
};

function taskInboxSlaParam(state: TaskInboxSlaQuery | undefined): TaskInboxApiSlaState | undefined {
  if (!state) return undefined;
  if (state === "on_track") return "normal";
  if (state === "due_soon") return "warning";
  return state;
}

export type WorkflowCycle = {
  id: string;
  quotationId: string;
  cycleNumber: number;
  cycleType: CycleType;
  resubmitReason: string | null;
  submittedAt: string | null;
  submittedBy: string | null;
  endedAt: string | null;
  createdAt: string;
};

export type InkCoverageBand = "le_30" | "le_50" | "le_70" | "le_100";

/**
 * Cycle-level legacy carton fields (OpenAPI `SalesData`) — carton spec lives on `lineItems`.
 * Không có header text (ghi chú, mô tả in, nơi/thời gian giao, yêu cầu bổ sung): khách hàng đã bỏ header BM02.
 */
export type SalesData = {
  updatedAt?: string;
  /** @deprecated Legacy single-row carton — use `lineItems`. */
  boxType?: string | null;
  /** @deprecated Legacy single-row inner alias. */
  lengthMm?: number | null;
  /** @deprecated Legacy single-row inner alias. */
  widthMm?: number | null;
  /** @deprecated Legacy single-row inner alias. */
  heightMm?: number | null;
  /** @deprecated Legacy single-row dimension mode. */
  dimensionType?: DimensionType | null;
  /** @deprecated Legacy single-row field. */
  material?: string | null;
  /** @deprecated Legacy single-row field. */
  layerCount?: number | null;
  /** @deprecated Legacy single-row field. */
  fluteType?: string | null;
  /** @deprecated Legacy single-row field. */
  productLoadKg?: number | null;
  /** @deprecated Legacy single-row field. */
  printColorCount?: number | null;
  /** @deprecated Legacy single-row field. */
  printSideCount?: number | null;
  /** @deprecated Legacy single-row quantity. */
  quantityPieces?: number | null;
};

/** One proposed paper build in the technical-run section. Seven layers, in order. */
export type QaRunPaperStructure = {
  paperTypes: string[];
  basisWeights: string[];
};

/** Per-line QA row (`quotation_line_items_qa`, QUO-06 / migration 052). Matches openapi `QaLineItemData`. */
export type QaLineDataRow = {
  lineNumber: number;
  runQaNote?: string | null;
  runBurstStandard?: string | null;
  runCompressionStandard?: string | null;
  runWeightLimitStandard?: string | null;
  runEdgeCrushStandard?: string | null;
  runSlipAngleStandard?: string | null;
  runMoistureResistance?: string | null;
  runMoistureResistanceTc?: number | null;
  runPaperStructures?: QaRunPaperStructure[] | null;
};

/** Một phần tử body `PUT /quotations/{code}/qa` (openapi `QaLineItemInput`). `false` → server giữ dữ liệu dòng. */
export type QaSaveLineItem = QaLineDataRow & { includesQaDetail: boolean };

/** Body `PUT /quotations/{code}/qa`: mọi dòng của báo giá, mỗi dòng một lần (openapi `QaSaveRequest`). */
export type QaSaveRequest = { lineItems: QaSaveLineItem[] };

/** Response `PUT /quotations/{code}/qa`: dữ liệu đã lưu của các dòng gửi `includesQaDetail: true`. */
export type QaSaveResponse = { lineItems: QaLineDataRow[] };

export type QaData = {
  /** When present (incl. empty array), GET contract supports line-scoped QA. */
  qaLineData?: QaLineDataRow[];
};

/** Bảng in P1–P7 của một dòng (openapi `RndPrintPlate`). */
export type RndPrintPlate = {
  plateNo: number;
  colorSystem?: string | null;
  formulaComposition?: string | null;
  quota?: string | null;
  trame?: string | null;
  anilox?: string | null;
};

/** Dữ liệu R&D một dòng (openapi `RndLineItemData` / `QuotationLineItemRnd`). */
export type RndLineDataRow = {
  lineNumber: number;
  printingPlateCost?: number | null;
  dieCost?: number | null;
  layoutCode?: string | null;
  layoutQuoteCode?: string | null;
  dieCode?: string | null;
  dieQuoteCode?: string | null;
  productionPlan?: string | null;
  rndNote?: string | null;
  fluteKind?: string | null;
  creasing?: string | null;
  sheetSize?: string | null;
  fluteOther?: string | null;
  printOtherNotes?: string | null;
  finishGlue?: string | null;
  finishStaple?: string | null;
  finishDieCut?: string | null;
  filmLamination?: string | null;
  bundlingMethod?: string | null;
  palletNotes?: string | null;
  palletCartonsPerLayer?: number | null;
  palletLayers?: number | null;
  palletWrapRounds?: number | null;
  printPlates?: RndPrintPlate[] | null;
  /** Chỉ GET `…/line-items/{n}/rnd`: file `rnd` đang sống của dòng, mới nhất trước (như `attachments` của Sales). */
  attachments?: QuotationAttachment[];
};

/** Một phần tử body `PUT /quotations/{code}/rnd` (openapi `RndLineItemInput`). `false` → server giữ dữ liệu dòng. */
export type RndSaveLineItem = RndLineDataRow & { includesRndDetail: boolean };

/** Body `PUT /quotations/{code}/rnd`: mọi dòng của báo giá, mỗi dòng một lần (openapi `RndSaveRequest`). */
export type RndSaveRequest = { lineItems: RndSaveLineItem[] };

/** Response `PUT /quotations/{code}/rnd`: dữ liệu đã lưu của các dòng gửi `includesRndDetail: true`. */
export type RndSaveResponse = { lineItems: RndLineDataRow[] };

export type RndData = {
  printingPlateCost?: number;
  dieCost?: number;
  layoutCode?: string | null;
  layoutQuoteCode?: string | null;
  dieCode?: string | null;
  dieQuoteCode?: string | null;
  productionPlan?: string | null;
  rndNote?: string | null;
  palletCartonsPerLayer?: number | null;
  palletLayers?: number | null;
  palletWrapRounds?: number | null;
  rndLineData?: RndLineDataRow[];
};


export type LineItemSalesProductSpec = {
  itemCode?: string | null;
  sapCode?: string | null;
  itemName: string;
  quantity: number;
  quantityUnit?: string | null;
  productionVolume?: number | null;
  productionVolumeUnit?: string | null;
  innerLengthMm?: number | null;
  innerWidthMm?: number | null;
  innerHeightMm?: number | null;
  outerLengthMm?: number | null;
  outerWidthMm?: number | null;
  outerHeightMm?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  layerCount?: number | null;
  fluteType: string;
  boxCategory?: string | null;
  boxStyle?: string | null;
  deliveryLocation?: string | null;
  salesLineNote?: string | null;
};

export type LineItemSalesTechnicalSpec = {
  paperStructureNote?: string | null;
  burstWithDriverNote?: string | null;
  burstWithoutDriverNote?: string | null;
  compressionStrengthNote?: string | null;
  productWeightG?: number | null;
};

export type LineItemSalesManufacturalSpec = {
  printColorCount?: number | null;
  inkCoverageBand?: InkCoverageBand | null;
  moistureResistance?: string | null;
  moistureResistanceTc?: number | null;
  laminationKind?: string | null;
  laminationSpec?: string | null;
  outerCoating?: string | null;
  /** BE follow-up: `outer_coating_spec` / OpenAPI `outerCoatingSpec`. */
  outerCoatingSpec?: string | null;
};

export type LineItemSalesPackageSpec = {
  unitsPerBundle?: number | null;
  bundlesPerPallet?: number | null;
  palletStackStrapped?: boolean | null;
  palletStackUnstrapped?: boolean | null;
  /** BE follow-up: `pallet_column_strap`. */
  palletColumnStrap?: boolean | null;
  shrinkWrap?: boolean | null;
  noShrinkWrap?: boolean | null;
};

export type LineItemSalesData = {
  productSpec: LineItemSalesProductSpec;
  technicalSpec: LineItemSalesTechnicalSpec;
  manufacturalSpec: LineItemSalesManufacturalSpec;
  packageSpec: LineItemSalesPackageSpec;
};

export type LineItemExecutionData = {
  unitPrice?: number | null;
  lineRemark?: string | null;
  /** EXECUTOR từ chối SKU (QUO-08, `054`). */
  rejected?: boolean;
  rejectionReason?: string | null;
};

/** GET aggregate per line (OpenAPI `QuotationLineItem`). */
export type QuotationLineItem = {
  id: string;
  lineNumber: number;
  salesData: LineItemSalesData;
  qaData?: Record<string, unknown> | null;
  rndData?: Record<string, unknown> | null;
  executionData?: LineItemExecutionData | null;
};

/**
 * Flat line view for summaries, executor grid, QA hints — not the GET wire shape.
 * Mirrors OpenAPI deprecated `LineItemFlat` / legacy GET responses.
 */
export type LineItemFlatView = {
  id?: string;
  /** Có khi dòng đến từ landing (`QuotationLineItemSummary`). */
  closingData?: LineClosingData | null;
  /** Chi phí R&D (VNĐ), có khi dòng đến từ landing (`QuotationLineItemSummary`); null khi R&D chưa nhập. */
  printingPlateCost?: number | null;
  dieCost?: number | null;
  lineNumber: number;
  itemCode?: string | null;
  sapCode?: string | null;
  itemName: string;
  fluteType: string;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  innerLengthMm?: number | null;
  innerWidthMm?: number | null;
  innerHeightMm?: number | null;
  outerLengthMm?: number | null;
  outerWidthMm?: number | null;
  outerHeightMm?: number | null;
  layerCount?: number | null;
  productWeightG?: number | null;
  printColorCount?: number | null;
  /** NULL khi nháp chưa nhập SL. */
  quantity: number | null;
  quantityUnit?: string | null;
  productionVolume?: number | null;
  productionVolumeUnit?: string | null;
  boxCategory?: string | null;
  boxStyle?: string | null;
  moistureResistance?: string | null;
  moistureResistanceTc?: number | null;
  laminationKind?: string | null;
  laminationSpec?: string | null;
  outerCoating?: string | null;
  outerCoatingSpec?: string | null;
  deliveryLocation?: string | null;
  salesLineNote?: string | null;
  burstWithDriverNote?: string | null;
  burstWithoutDriverNote?: string | null;
  compressionStrengthNote?: string | null;
  paperStructureNote?: string | null;
  unitsPerBundle?: number | null;
  bundlesPerPallet?: number | null;
  palletStackStrapped?: boolean | null;
  palletStackUnstrapped?: boolean | null;
  palletColumnStrap?: boolean | null;
  shrinkWrap?: boolean | null;
  noShrinkWrap?: boolean | null;
  inkCoverageBand?: InkCoverageBand | null;
  unitPrice?: number | null;
  lineRemark?: string | null;
  /** EXECUTOR từ chối SKU (QUO-08). */
  rejected?: boolean;
  rejectionReason?: string | null;
};

/** @deprecated Use `LineItemFlatView` for UI summaries or `QuotationLineItem` for GET parse. */
export type LineItem = LineItemFlatView;

/** GET `/quotations/{code}` line summary (`QuotationLineItemSummary` in OpenAPI). */
/** GET `.../line-items/{lineNumber}/sales` — `quotation_line_items_sales` row. */
export type QuotationLineItemSales = {
  lineNumber: number;
  /** Sales-section files of this line (not soft-deleted, newest first). */
  attachments: QuotationAttachment[];
  boxCategory?: string | null;
  boxStyle?: string | null;
  paperStructure1?: string | null;
  paperStructure2?: string | null;
  paperStructure3?: string | null;
  paperStructure4?: string | null;
  paperStructure5?: string | null;
  paperStructure6?: string | null;
  paperStructure7?: string | null;
  burstWithDriverNote?: string | null;
  compressionStrengthNote?: string | null;
  productWeightG?: number | null;
  printColorCount?: number | null;
  inkCoverageBand?: string | null;
  moistureResistance?: string | null;
  moistureResistanceTc?: number | null;
  laminationKind?: string | null;
  laminationSpec?: string | null;
  outerCoating?: string | null;
  outerCoatingSpec?: string | null;
  unitsPerBundle?: number | null;
  bundlesPerPallet?: number | null;
  palletStackStrapped?: boolean | null;
  palletStackUnstrapped?: boolean | null;
  palletColumnStrap?: boolean | null;
  shrinkWrap?: boolean | null;
  noShrinkWrap?: boolean | null;
  deliveryLocation?: string | null;
  salesLineNote?: string | null;
};

export type QuotationLineItemSummary = {
  lineNumber: number;
  itemName: string;
  fluteType: string;
  /** NULL khi nháp chưa nhập SL. */
  quantity: number | null;
  quantityUnit?: string | null;
  productionVolume?: number | null;
  productionVolumeUnit?: string | null;
  innerLengthMm?: number | null;
  innerWidthMm?: number | null;
  innerHeightMm?: number | null;
  outerLengthMm?: number | null;
  outerWidthMm?: number | null;
  outerHeightMm?: number | null;
  layerCount?: number | null;
  /** Mô tả sản phẩm BM02 (Loại thùng / Kiểu dáng thùng), hiện trên bảng SKU tab Kỹ thuật. */
  boxCategory?: string | null;
  boxStyle?: string | null;
  /** QUO-13: giá EXECUTOR / từ chối và kết quả Sales chốt của SKU (`LineClosingData`). */
  closingData?: LineClosingData | null;
  /** QUO-08: chi phí R&D (readOnly) cho hàng SKU tab Tổng hợp; null khi R&D chưa nhập. */
  printingPlateCost?: number | null;
  dieCost?: number | null;
};

/** `QuotationLineItemSummary.closingData` (`059`). `won` null = Sales chưa chốt hoặc SKU bị EXECUTOR từ chối. */
export type LineClosingData = {
  unitPrice: number | null;
  executorRejected: boolean;
  executorRejectionReason: string | null;
  /** Remark EXECUTOR của SKU; landing cũ không có → undefined. */
  lineRemark?: string | null;
  won: boolean | null;
  actualUnitPrice: number | null;
  lostReason: string | null;
};

/** GET `/quotations/{code}` wire envelope. Mapped to `QuotationDetailResponse` in the client. */
export type QuotationLandingResponse = {
  quotation: Quotation;
  currentCycle?: WorkflowCycle | null;
  tasks: QuotationTask[];
  lineItems: QuotationLineItemSummary[];
};

export type QuotationDetailLineItem = QuotationLineItem | LineItemFlatView | QuotationLineItemSummary;

/** Draft create/update line replace (OpenAPI `LineItemSalesInput`). */
export type LineItemSalesInput = {
  lineNumber?: number;
  itemCode?: string;
  sapCode?: string;
  itemName: string;
  fluteType: string;
  lengthMm?: number;
  widthMm?: number;
  heightMm?: number;
  innerLengthMm?: number;
  innerWidthMm?: number;
  innerHeightMm?: number;
  outerLengthMm?: number;
  outerWidthMm?: number;
  outerHeightMm?: number;
  layerCount: number;
  productWeightG?: number;
  printColorCount?: number;
  quantity: number;
  quantityUnit?: string;
  productionVolume?: number;
  productionVolumeUnit?: string;
  deliveryLocation?: string;
  salesLineNote?: string;
  burstWithDriverNote?: string;
  burstWithoutDriverNote?: string;
  compressionStrengthNote?: string;
  paperStructureNote?: string;
  unitsPerBundle?: number;
  bundlesPerPallet?: number;
  palletStackStrapped?: boolean;
  palletStackUnstrapped?: boolean;
  shrinkWrap?: boolean;
  noShrinkWrap?: boolean;
  inkCoverageBand?: InkCoverageBand;
  lineRemark?: string;
  boxCategory?: string;
  boxStyle?: string;
  moistureResistance?: string;
  moistureResistanceTc?: number;
  laminationKind?: string;
  /** @deprecated Write alias for `laminationKind`. */
  lamination?: string;
  laminationSpec?: string;
  /** @deprecated Write alias for `laminationSpec`. */
  laminationTc?: string;
  outerCoating?: string;
};

/** Executor consolidation patch (OpenAPI `LineItemConsolidationPatch`). */
export type ExecutorConsolidationData = {
  deliveryTerms?: string | null;
  consolidationNote?: string | null;
  paymentTerms?: string | null;
  vatRate?: number;
};

/** `GET …/line-items/{lineNumber}/executor` — dữ liệu EXECUTOR một SKU + chi phí R&D (chỉ đọc). */
export type ExecutorLineDataRow = {
  lineNumber: number;
  unitPrice: number | null;
  lineRemark: string | null;
  rejected: boolean;
  rejectionReason: string | null;
  printingPlateCost: number | null;
  dieCost: number | null;
  /** Tệp EXECUTOR (`executor_consolidation`) của SKU, tối đa 3. */
  attachments?: QuotationAttachment[];
};

export type ExecutorLineItemInput = {
  lineNumber: number;
  /** `false`: server giữ dòng đã lưu, bỏ qua field khác. Mặc định `true`. */
  includesExecutorDetail?: boolean;
  unitPrice?: number | null;
  lineRemark?: string | null;
  rejected?: boolean;
  rejectionReason?: string | null;
};

/** Body `PUT /quotations/{code}/executor/consolidation`: phần chung + mọi dòng của báo giá. */
export type ExecutorSaveRequest = {
  deliveryTerms: string | null;
  consolidationNote: string | null;
  paymentTerms: string | null;
  vatRate: number | null;
  lineItems: ExecutorLineItemInput[];
};

export type ExecutorSaveResponse = {
  consolidation: ExecutorConsolidationData;
  lineItems: ExecutorLineDataRow[];
};

export type QuotationTask = {
  id: string;
  quotationId: string;
  cycleId: string;
  taskType: TaskType;
  taskStatus: TaskStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  slaStartedAt?: string | null;
  slaDeadlineAt?: string | null;
  slaCompletedAt?: string | null;
  slaDurationHours?: number | null;
  slaAlertState?: string | null;
};

export type CustomerSnapshot = {
  customerType?: string;
  customerCode?: string;
  customerName?: string;
  taxId?: string;
  phone?: string;
  email?: string;
  addressLine?: string;
  province?: string;
  contactId?: string | null;
  contactFullName?: string | null;
};

export type QuotationDetailResponse = {
  quotation: Quotation;
  /** GET landing: chỉ có khi chu kỳ hiện tại là `re_submit`. */
  resubmitReason?: string | null;
  currentCycle: WorkflowCycle | null;
  salesData: SalesData | null;
  qaData: QaData | null;
  rndData: RndData | null;
  executorConsolidation: ExecutorConsolidationData | null;
  customerSnapshot: CustomerSnapshot | null;
  lineItems?: QuotationDetailLineItem[];
  tasks: QuotationTask[];
  /** Task của mọi vòng (tab «Lịch sử SLA»). */
  taskHistory?: (QuotationTask & { cycleNumber: number })[];
};

export type QuotationAttachment = {
  id: string;
  quotationId: string;
  /** Dòng SKU của tệp. */
  lineNumber?: number;
  cycleId: string;
  section: AttachmentSection;
  fileName: string;
  fileExtension: string;
  mimeType: string;
  fileSizeBytes: number;
  storageKey: string;
  uploadedBy: string;
  uploadedByRole: string;
  uploadedAt: string;
  deletedAt?: string | null;
};

export type WorkflowEvent = {
  id: number;
  quotationId: string;
  cycleId: string;
  fromStatus: string | null;
  toStatus: string | null;
  actionType: string;
  actorUsername: string;
  actorRole: string;
  actionAt: string;
  actionNote: string | null;
};

export type QuotationAuditEvent = {
  id: number;
  occurredAt: string;
  actorUsername?: string | null;
  actorRole?: string | null;
  action?: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
};

export type Revision = {
  id: string;
  quotationId: string;
  cycleId: string;
  revisionNumber: number;
  revisionCode: string;
  createdAt: string;
  createdBy: string;
};

/** Sales file metadata sent per SKU on draft save (OpenAPI `DraftLineItemInput.attachments`). */
export type DraftLineAttachmentInput = { fileName: string; mimeType: string; size: number };

type Nullable<T> = { [K in keyof T]?: T[K] | null };

/** One SKU of a draft save (OpenAPI `DraftLineItemInput`); every field except `lineNumber` is optional/nullable. */
export type DraftLineItemInput = { lineNumber: number; includesSalesDetail?: boolean } & Nullable<
  Pick<
    LineItemSalesInput,
    | "itemName"
    | "quantity"
    | "quantityUnit"
    | "productionVolume"
    | "productionVolumeUnit"
    | "innerLengthMm"
    | "innerWidthMm"
    | "innerHeightMm"
    | "outerLengthMm"
    | "outerWidthMm"
    | "outerHeightMm"
    | "layerCount"
    | "fluteType"
    | "boxCategory"
    | "boxStyle"
    | "burstWithDriverNote"
    | "compressionStrengthNote"
    | "productWeightG"
    | "printColorCount"
    | "inkCoverageBand"
    | "moistureResistance"
    | "moistureResistanceTc"
    | "laminationKind"
    | "laminationSpec"
    | "outerCoating"
    | "unitsPerBundle"
    | "bundlesPerPallet"
    | "palletStackStrapped"
    | "palletStackUnstrapped"
    | "shrinkWrap"
    | "noShrinkWrap"
    | "deliveryLocation"
    | "salesLineNote"
  >
> &
  Nullable<{
    paperStructure1: string;
    paperStructure2: string;
    paperStructure3: string;
    paperStructure4: string;
    paperStructure5: string;
    paperStructure6: string;
    paperStructure7: string;
    outerCoatingSpec: string;
    palletColumnStrap: boolean;
  }> & { attachments?: DraftLineAttachmentInput[] };

/** Body of POST `/quotations` and PUT `/quotations/{code}` (OpenAPI `QuotationDraftSaveRequest`). */
export type QuotationDraftSaveBody = {
  customerId: string;
  contactId: string;
  lineItems: DraftLineItemInput[];
  /** Chỉ PUT nháp gửi lại (chu kỳ `re_submit`); null/rỗng xóa lý do đã lưu. */
  resubmitReason?: string | null;
  /** Chỉ POST: UUID chống tạo trùng; gửi lại đúng giá trị khi Thử lại → backend trả nháp đã tạo. */
  clientRequestId?: string;
};

/** @deprecated Use `QuotationDraftSaveBody`. Still imported by `salesDraftFormModel.ts` until T11. */
export type QuotationSalesDraftBody = Omit<QuotationDraftSaveBody, "lineItems"> & {
  lineItems: LineItemSalesInput[];
};

/** Legacy body accepted until T11/T16 move callers to `QuotationDraftSaveBody`. */
export type CreateQuotationBody = QuotationDraftSaveBody | QuotationSalesDraftBody;

export type UpdateQuotationDraftBody = QuotationDraftSaveBody | QuotationSalesDraftBody;

export type ListQuotationsParams = {
  q?: string;
  workflowStatus?: WorkflowStatus;
  businessOutcome?: BusinessOutcome;
  cycleType?: CycleType;
  page?: number;
  pageSize?: number;
};

export type SubmitQuotationBody = {
  resubmitReason?: string;
};

export type ResubmitSubmitBody = {
  resubmitReason: string;
};

export class QuotationsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "QuotationsApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: ApiJsonRequestOptions): Promise<T> {
  try {
    return await apiJsonRequest<T>(path, init);
  } catch (error) {
    if (error instanceof HttpRequestError) {
      const message =
        error.code === "NETWORK" ? "Không kết nối được máy chủ báo giá." : error.message;
      throw new QuotationsApiError(error.status, error.code, message);
    }
    throw error;
  }
}

function quotationPath(code: string): string {
  return `/quotations/${encodeURIComponent(code)}`;
}

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export type ListQuotationsOptions = { redirectOnForbidden?: boolean };

export function listQuotations(
  params: ListQuotationsParams = {},
  options?: ListQuotationsOptions,
): Promise<QuotationTableListResponse> {
  return request<unknown>(`/quotations${queryString(params)}`, {
    redirectOnForbidden: options?.redirectOnForbidden,
  }).then(mapQuotationTableListResponse);
}

export function listTaskInbox(params: ListTaskInboxParams = {}): Promise<TaskInboxResponse> {
  const { slaAlertState, ...rest } = params;
  return request<TaskInboxResponse>(
    `/tasks${queryString({
      ...rest,
      slaAlertState: taskInboxSlaParam(slaAlertState),
    })}`,
  ).then((raw) => ({
    ...raw,
    tasks: (raw.tasks ?? []).map((item) => ({
      quotation: mapQuotationFromApi(item.quotation),
      task: item.task,
    })),
  }));
}

export type SaveQuotationDraftOptions = { redirectOnForbidden?: boolean };

export function createQuotation(
  body: CreateQuotationBody,
  options?: SaveQuotationDraftOptions,
): Promise<QuotationDetailResponse> {
  return request("/quotations", {
    method: "POST",
    body: JSON.stringify(body),
    redirectOnForbidden: options?.redirectOnForbidden,
  });
}

/** Landing layout from GET; mutate/submit responses may be full `QuotationDetailResponse`. */
export function getQuotation(code: string): Promise<QuotationDetailResponse> {
  return request<unknown>(quotationPath(code)).then(mapQuotationDetailResponse);
}

export function getQuotationLineItemSales(
  code: string,
  lineNumber: number,
): Promise<QuotationLineItemSales> {
  return request<unknown>(
    `${quotationPath(code)}/line-items/${lineNumber}/sales`,
  ).then(mapQuotationLineItemSalesFromApi);
}

export function getQuotationLineItemQa(code: string, lineNumber: number): Promise<QaLineDataRow> {
  return request<QaLineDataRow>(`${quotationPath(code)}/line-items/${lineNumber}/qa`);
}

export function getQuotationLineItemRnd(code: string, lineNumber: number): Promise<RndLineDataRow> {
  return request<RndLineDataRow>(`${quotationPath(code)}/line-items/${lineNumber}/rnd`);
}

/** QUO-08: dữ liệu EXECUTOR một SKU + chi phí bản in/khuôn của R&D. */
export function getQuotationLineItemExecutor(code: string, lineNumber: number): Promise<ExecutorLineDataRow> {
  return request<ExecutorLineDataRow>(`${quotationPath(code)}/line-items/${lineNumber}/executor`);
}

export function updateQuotationDraft(
  code: string,
  body: UpdateQuotationDraftBody,
  options?: SaveQuotationDraftOptions,
): Promise<QuotationDetailResponse> {
  return request(quotationPath(code), {
    method: "PUT",
    body: JSON.stringify(body),
    redirectOnForbidden: options?.redirectOnForbidden,
  });
}

export function cancelQuotation(code: string): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/cancel`, { method: "POST" });
}

export function deleteQuotation(code: string): Promise<void> {
  return request(quotationPath(code), { method: "DELETE" });
}

export function submitQuotation(code: string, body?: SubmitQuotationBody): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/submit`, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });
}

export function prepareResubmit(code: string, resubmitReason: string): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/resubmit/prepare`, { method: "POST", body: JSON.stringify({ resubmitReason }) });
}

export function resubmitSubmit(code: string, body: ResubmitSubmitBody): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/resubmit/submit`, { method: "POST", body: JSON.stringify(body) });
}

/** Bước ADMIN sao chép đến (cộng dồn); khớp schema CloneStep trong openapi. */
export type CloneStep = "sales_draft" | "sales_submitted" | "qa_rnd" | "executor";

export type CloneOption = { step: CloneStep; resultStatus: WorkflowStatus };

/** `missingAttachments`: file nguồn không còn trên kho nên không được sao chép. */
export type CloneQuotationResponse = QuotationDetailResponse & {
  missingAttachments?: { lineNumber: number; section: string; fileName: string }[];
};

/** Sales: không truyền copyThroughStep. ADMIN: bắt buộc copyThroughStep. */
export function cloneQuotation(
  code: string,
  body?: { copyThroughStep?: CloneStep },
): Promise<CloneQuotationResponse> {
  return request(`${quotationPath(code)}/clone`, { method: "POST", body: JSON.stringify(body ?? {}) });
}

/** ADMIN: các bước nguồn đã qua (theo thứ tự) kèm trạng thái bản sao sẽ có. */
export function getCloneOptions(code: string): Promise<{ steps: CloneOption[] }> {
  return request(`${quotationPath(code)}/clone-options`);
}

/** Một SKU khi Sales chốt báo giá approved (QUO-13): won kèm giá bán thực tế > 0, hoặc lost kèm lý do. */
export type CloseLineItemInput = {
  lineNumber: number;
  won: boolean;
  actualUnitPrice?: number | null;
  lostReason?: string | null;
};

/**
 * `POST /quotations/{code}/close` (SALES chủ): approved → `lineItems` gồm đúng các SKU EXECUTOR đã báo giá;
 * rejected → không gửi `lineItems`. Báo giá sang `closed`; response là landing (`GET /quotations/{code}`).
 */
export function closeQuotation(code: string, body: { lineItems?: CloseLineItemInput[] } = {}): Promise<QuotationDetailResponse> {
  return request<unknown>(`${quotationPath(code)}/close`, { method: "POST", body: JSON.stringify(body) }).then(
    mapQuotationDetailResponse,
  );
}

export function startTask(code: string, taskType: TaskType): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/tasks/${encodeURIComponent(taskType)}/start`, { method: "POST" });
}

/** EXECUTOR Hoàn thành tổng hợp: trả chi tiết báo giá. R&D Hoàn thành task chung dùng `completeQaRndTask`. */
export function completeTask(
  code: string,
  taskType: Exclude<TaskType, "qa_rnd_review">,
): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/tasks/${encodeURIComponent(taskType)}/complete`, { method: "POST" });
}

/** Response của R&D Hoàn thành task chung: header báo giá + QA / R&D từng SKU (`QaRndCompleteResponse`). */
export type QaRndCompleteResponse = {
  quotation: Quotation;
  lineItems: { lineNumber: number; qaData: QaLineDataRow | null; rndData: RndLineDataRow | null }[];
};

export async function completeQaRndTask(code: string): Promise<QaRndCompleteResponse> {
  const raw = await request<{ quotation: unknown; lineItems: QaRndCompleteResponse["lineItems"] }>(
    `${quotationPath(code)}/tasks/qa_rnd_review/complete`,
    { method: "POST" },
  );
  return { quotation: mapQuotationFromApi(raw.quotation), lineItems: raw.lineItems ?? [] };
}

/** Form in được: Sales (BM02), QA, R&D. */
export type QuotationPrintForm = "sales" | "qa" | "rnd";

export type QuotationPrintResponse = {
  /** Presigned GET URL (Content-Disposition attachment) tới file PDF trên S3. */
  url: string;
  /** Tên file gợi ý (.pdf). */
  fileName: string;
};

/** Sinh PDF của một form trên backend (S3) và trả URL tải. Không polling, không retry. */
export function printQuotationForm(code: string, form: QuotationPrintForm): Promise<QuotationPrintResponse> {
  return request(`${quotationPath(code)}/print`, { method: "POST", body: JSON.stringify({ form }) });
}

/** QA lưu mọi dòng trong một lần (route ghi QA duy nhất). */
export function saveQuotationQa(code: string, body: QaSaveRequest): Promise<QaSaveResponse> {
  return request(`${quotationPath(code)}/qa`, { method: "PUT", body: JSON.stringify(body) });
}

/** R&D lưu mọi dòng trong một lần (route ghi R&D duy nhất, QUO-07). */
export function saveQuotationRnd(code: string, body: RndSaveRequest): Promise<RndSaveResponse> {
  return request(`${quotationPath(code)}/rnd`, { method: "PUT", body: JSON.stringify(body) });
}

/** EXECUTOR lưu phần chung + mọi dòng trong một lần (QUO-08, route ghi EXECUTOR duy nhất). */
export function saveQuotationExecutor(code: string, body: ExecutorSaveRequest): Promise<ExecutorSaveResponse> {
  return request(`${quotationPath(code)}/executor/consolidation`, { method: "PUT", body: JSON.stringify(body) });
}

export function getQuotationHistory(
  code: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<{
  events: WorkflowEvent[];
  auditEvents: QuotationAuditEvent[];
  page: number;
  pageSize: number;
  total: number;
}> {
  return request(`${quotationPath(code)}/history${queryString(params)}`);
}

export function listRevisions(code: string): Promise<{ revisions: Revision[] }> {
  return request(`${quotationPath(code)}/revisions`);
}

export function getRevision(
  code: string,
  revisionCode: string,
): Promise<{ revision: Revision; snapshot: Record<string, unknown> }> {
  return request(`${quotationPath(code)}/revisions/${encodeURIComponent(revisionCode)}`);
}

export function similarByProduct(code: string): Promise<{ quotations: Quotation[]; page: number; pageSize: number; total: number }> {
  return request(`${quotationPath(code)}/similar-by-product`);
}

export function similarByCustomer(code: string): Promise<{ quotations: Quotation[]; page: number; pageSize: number; total: number }> {
  return request(`${quotationPath(code)}/similar-by-customer`);
}

export function listCustomerQuotations(
  customerCode: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<{ quotations: Quotation[]; page: number; pageSize: number; total: number }> {
  return request<unknown>(`/customers/${encodeURIComponent(customerCode)}/quotations${queryString(params)}`).then(
    (raw) => {
      const r = raw as { quotations?: unknown[]; page?: number; pageSize?: number; total?: number };
      return {
        quotations: (r.quotations ?? []).map((item) => mapQuotationFromApi(item)),
        page: Number(r.page ?? 1),
        pageSize: Number(r.pageSize ?? 20),
        total: Number(r.total ?? 0),
      };
    },
  );
}

/** QUO-11 — mọi tệp đang sống của báo giá (`GET /quotations/{code}/attachments`, section có tệp, theo SKU). */
export function listAttachments(code: string): Promise<{ attachments: QuotationAttachment[] }> {
  return request(`${quotationPath(code)}/attachments`);
}

export function confirmAttachment(
  code: string,
  body: {
    lineNumber: number;
    fileName: string;
    mimeType: string;
    section: AttachmentSection;
    size: number;
    storageKey: string;
  },
): Promise<{ attachment: QuotationAttachment }> {
  return request(`${quotationPath(code)}/attachments/confirm`, { method: "POST", body: JSON.stringify(body) });
}

export function deleteAttachment(code: string, attachmentId: string): Promise<{ ok: boolean }> {
  return request(`${quotationPath(code)}/attachments/${encodeURIComponent(attachmentId)}`, { method: "DELETE" });
}

export async function uploadAttachmentFile(
  code: string,
  file: File,
  section: AttachmentSection,
  lineNumber: number,
): Promise<QuotationAttachment> {
  const fileName = sanitizeStorageFileName(file.name);
  if (!fileName) {
    throw new QuotationsApiError(400, "VALIDATION_ERROR", "Tên tệp không hợp lệ.");
  }
  const mimeType = file.type || "application/octet-stream";
  const storageKey = quotationAttachmentStorageKey(code, lineNumber, section, fileName);
  await putObjectToS3(storageKey, file, mimeType);
  const confirmed = await confirmAttachment(code, {
    lineNumber,
    fileName,
    mimeType,
    section,
    size: file.size,
    storageKey,
  });
  return confirmed.attachment;
}

const VALIDATION_MESSAGE_VI: Record<string, string> = {
  "Each line item requires itemName (LIN-02).": "Mỗi dòng cần Tên SP (LIN-02).",
  "Each line item requires fluteType (LIN-03).": "Mỗi dòng cần Sóng (LIN-03).",
  "Each line item requires layerCount > 0 (LIN-10).": "Mỗi dòng cần Lớp > 0 (LIN-10).",
  "Each line item requires quantity >= 1 (LIN-08).": "Mỗi dòng cần SL ≥ 1 (LIN-08).",
  "Each line item requires a full inner dimension set (LIN-04i…06i).":
    "Mỗi dòng cần đủ bộ kích thước lọt lòng (D/R/C > 0).",
  "Each line item requires a full outer dimension set (LIN-04o…06o).":
    "Mỗi dòng cần đủ bộ kích thước phủ bì (D/R/C > 0).",
  "At least one line item is required to submit.":
    "Cần ít nhất một dòng sản phẩm BM02 để gửi báo giá.",
  "Customer not found.": "Không tìm thấy khách hàng.",
  "Customer must be active to submit.":
    "Khách hàng phải ở trạng thái active để gửi báo giá.",
  "Contact is required for business customers.":
    "Khách doanh nghiệp cần chọn người liên hệ.",
};

function localizeQuotationValidationMessage(message: string): string {
  const trimmed = message.trim();
  if (VALIDATION_MESSAGE_VI[trimmed]) return VALIDATION_MESSAGE_VI[trimmed]!;
  const fmt = /^Invalid lineItems\[(\d+)\]\.(\w+)\.?$/.exec(trimmed);
  if (fmt) {
    const label = lineItemFieldLabel(fmt[2]!);
    return `Dữ liệu dòng ${Number(fmt[1]) + 1} không hợp lệ (${label}).`;
  }
  return trimmed;
}

/** Thông điệp 409 của API quotation (backend viết tiếng Anh) → tiếng Việt. */
const CONFLICT_MESSAGE_VI: Record<string, string> = {
  "A conflicting record already exists.": "Dữ liệu này đã tồn tại.",
  "A re-submit draft cannot be deleted; cancel it instead.": "Không xóa được nháp gửi lại; hãy hủy báo giá.",
  "Current cycle was already submitted.": "Báo giá đã được gửi xử lý.",
  "Current cycle was submitted; sales data is locked.": "Báo giá đã gửi xử lý, dữ liệu Sales đã khóa.",
  "Customer or contact no longer exists.": "Khách hàng hoặc người liên hệ không còn tồn tại.",
  "Data changed while completing the task. Reload and try again.":
    "Dữ liệu đã thay đổi khi đang hoàn thành công việc. Vui lòng tải lại và thử lại.",
  "EXECUTOR attachments can only change while the quotation is in executor_consolidation.":
    "Chỉ thêm hoặc xóa được tệp EXECUTOR khi báo giá đang ở bước tổng hợp.",
  "No workflow cycle.": "Báo giá chưa có chu kỳ xử lý.",
  "Only approved or rejected quotations can be closed.": "Chỉ đóng được báo giá đã duyệt hoặc bị từ chối.",
  "Only draft quotations can be deleted.": "Chỉ xóa được báo giá nháp.",
  "Only draft quotations can be updated.": "Chỉ sửa được báo giá nháp.",
  "Quotation is already cancelled.": "Báo giá đã được hủy.",
  "Quotation is closed; attachments cannot be changed.": "Báo giá đã đóng, không thay đổi được tệp đính kèm.",
  "Quotation is no longer a draft.": "Báo giá không còn là nháp.",
  "Quotation is no longer open for closing.": "Báo giá không còn ở trạng thái chờ đóng.",
  "Quotation is no longer rejected.": "Báo giá không còn ở trạng thái bị từ chối.",
  "Quotation must be in draft to submit.": "Chỉ gửi xử lý được báo giá nháp.",
  "Quotation status does not allow printing this form.": "Trạng thái báo giá hiện tại không cho in biểu mẫu này.",
  "R&D attachments can only change while the quotation is in qa_rnd_review.":
    "Chỉ thêm hoặc xóa được tệp R&D khi báo giá đang ở bước QA / R&D đánh giá.",
  "Re-submit is only allowed from a rejected quotation.": "Chỉ gửi lại được báo giá bị từ chối.",
  "Role data is not editable at this workflow stage.": "Không sửa được dữ liệu ở bước quy trình hiện tại.",
  "Sales attachments can only change while the quotation is a draft.":
    "Chỉ thêm hoặc xóa được tệp Sales khi báo giá là nháp.",
  "Sales can only cancel a re-submit draft; delete a new draft instead.":
    "Sales chỉ hủy được nháp gửi lại; với nháp mới hãy xóa.",
  "Sales closing task is not open.": "Công việc đóng báo giá chưa mở hoặc đã hoàn thành.",
  "Task is already completed.": "Công việc đã được hoàn thành.",
  "Task is completed; role data is read-only.": "Công việc đã hoàn thành, dữ liệu chỉ được xem.",
  "Task is not active for the current workflow stage.": "Công việc không thuộc bước quy trình hiện tại.",
  "Task is not open for this workflow stage.": "Công việc chưa mở ở bước quy trình này.",
  "The Sales owner is no longer assigned to this customer.": "Sales phụ trách không còn được gán cho khách hàng này.",
  "The source quotation has not completed this step.": "Bước nguồn chưa hoàn tất.",
  "Use POST /quotations/{code}/close to close the quotation.": "Hãy dùng chức năng đóng báo giá.",
  "Use POST /quotations/{code}/submit to finish the draft.": "Hãy dùng chức năng gửi xử lý để hoàn tất nháp.",
  "clientRequestId is already used.": "Yêu cầu tạo báo giá bị trùng. Vui lòng tải lại.",
};

function localizeQuotationConflictMessage(message: string): string {
  const trimmed = message.trim();
  if (CONFLICT_MESSAGE_VI[trimmed]) return CONFLICT_MESSAGE_VI[trimmed]!;
  const max = /^Maximum (\d+) attachments per line and section\.$/.exec(trimmed);
  if (max) return `Mỗi dòng và mục chỉ được tối đa ${max[1]} tệp đính kèm.`;
  return "Dữ liệu đã thay đổi. Vui lòng tải lại.";
}

/** Backend trả `CUSTOMER_NOT_ASSIGNED` (400) khi quan hệ Sales–khách không còn hiệu lực (tạo, lưu nháp, submit). */
export function isCustomerNotAssignedError(error: unknown): boolean {
  return error instanceof QuotationsApiError && error.code === "CUSTOMER_NOT_ASSIGNED";
}

/** Toast khi «Lưu & xử lý» bị chặn vì khách đã không còn gán cho Sales. */
export function customerNotAssignedToastMessage(customerName: string | null | undefined): string {
  const name = customerName?.trim();
  return `Khách hàng ${name ? `${name} ` : ""}đã không gán cho bạn. Liên hệ admin để biết chi tiết.`;
}

export function quotationsErrorMessage(error: unknown): string {
  if (!(error instanceof QuotationsApiError)) return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
  if (error.code === "VALIDATION_ERROR") {
    return (
      localizeQuotationValidationMessage(error.message) ||
      "Dữ liệu không hợp lệ. Kiểm tra các trường bắt buộc."
    );
  }
  if (error.code === "CUSTOMER_NOT_ASSIGNED") return "Khách hàng không tồn tại hoặc không thuộc phạm vi Sales của bạn.";
  if (error.code === "FORBIDDEN") return "Bạn không có quyền thực hiện thao tác này.";
  if (error.code === "UNAUTHORIZED") return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (error.code === "NOT_FOUND") return "Không tìm thấy báo giá.";
  if (error.code === "CONFLICT") return localizeQuotationConflictMessage(error.message);
  if (error.code === "INTERNAL_ERROR") return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
  if (error.code === "NETWORK") return error.message;
  return error.message || "Không thể hoàn tất thao tác. Vui lòng thử lại.";
}
