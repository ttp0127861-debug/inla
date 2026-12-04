import { lineItemFieldLabel } from "../lib/bm02LineItems";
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
  | "accounting_review"
  | "director_review"
  | "approved"
  | "rejected";

export type BusinessOutcome = "not_updated" | "sent_to_customer" | "won" | "lost";
export type CycleType = "new" | "re_submit";
export type DimensionType = "inner" | "outer";

export type TaskType =
  | "qa_review"
  | "rnd_review"
  | "executor_consolidation"
  | "accounting_review"
  | "director_review";

export type TaskStatus = "pending" | "in_progress" | "completed" | "skipped";

export type AttachmentSection =
  | "sales"
  | "qa"
  | "rnd"
  | "executor_intake"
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
  workflowStatus: WorkflowStatus;
  businessOutcome: BusinessOutcome;
  currentCycleId: string | null;
  currentCycleNumber?: number;
  currentCycleType?: CycleType;
  createdAt: string;
  createdBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  /** Present on some payloads when the consolidation header is joined. */
  finalQuotationValue?: number | null;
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
  task: QuotationTask;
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

/** Cycle-level Sales header — carton spec lives on `lineItems` (OpenAPI `SalesData`). */
export type SalesData = {
  salesNote?: string | null;
  deliveryLocation?: string | null;
  desiredDeliveryTime?: string | null;
  additionalRequirements?: string | null;
  /** Cycle-level print description (SAL-19); OpenAPI marks deprecated vs line grid. */
  printingDescription?: string | null;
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

/** Per-line QA row — align OpenAPI when backend ships `qaLineData`. */
export type QaLineDataRow = {
  lineNumber: number;
  qualityAssessmentResult?: string | null;
  qaNote?: string | null;
  burstStandard?: string | null;
  compressionStandard?: string | null;
  weightLimitStandard?: string | null;
  kcgStandard?: string | null;
  kcgQaSxProposal1?: string | null;
  kcgQaSxProposal2?: string | null;
  kcgQaSxProposal3?: string | null;
  edgeCrushStandard?: string | null;
  slipAngleStandard?: string | null;
  waterproofStandard?: string | null;
  facePaperType?: string | null;
  faceBasisWeight?: string | null;
  flutePaperType?: string | null;
  fluteBasisWeight?: string | null;
  middlePaperType?: string | null;
  middleBasisWeight?: string | null;
  flute2PaperType?: string | null;
  flute2BasisWeight?: string | null;
  middle2PaperType?: string | null;
  middle2BasisWeight?: string | null;
  flute3PaperType?: string | null;
  flute3BasisWeight?: string | null;
  bottomPaperType?: string | null;
  bottomBasisWeight?: string | null;
  runQualityAssessmentResult?: string | null;
  runQaNote?: string | null;
  runBurstStandard?: string | null;
  runCompressionStandard?: string | null;
  runWeightLimitStandard?: string | null;
  runKcgStandard?: string | null;
  runEdgeCrushStandard?: string | null;
  runSlipAngleStandard?: string | null;
  runWaterproofStandard?: string | null;
  runKcgQaSxProposal1?: string | null;
  runFacePaperType?: string | null;
  runFaceBasisWeight?: string | null;
  runFlutePaperType?: string | null;
  runFluteBasisWeight?: string | null;
  runMiddlePaperType?: string | null;
  runMiddleBasisWeight?: string | null;
  runFlute2PaperType?: string | null;
  runFlute2BasisWeight?: string | null;
  runMiddle2PaperType?: string | null;
  runMiddle2BasisWeight?: string | null;
  runFlute3PaperType?: string | null;
  runFlute3BasisWeight?: string | null;
  runBottomPaperType?: string | null;
  runBottomBasisWeight?: string | null;
  runPaperStructures?: QaRunPaperStructure[] | null;
};

export type QaData = {
  qualityAssessmentResult?: string | null;
  /** @deprecated QA-02 removed from UI; backend may still return until migration. */
  qualityRequirements?: string | null;
  qaNote?: string | null;
  burstStandard?: string | null;
  compressionStandard?: string | null;
  weightLimitStandard?: string | null;
  kcgStandard?: string | null;
  kcgQaSxProposal1?: string | null;
  kcgQaSxProposal2?: string | null;
  kcgQaSxProposal3?: string | null;
  edgeCrushStandard?: string | null;
  slipAngleStandard?: string | null;
  waterproofStandard?: string | null;
  facePaperType?: string | null;
  faceBasisWeight?: string | null;
  flutePaperType?: string | null;
  fluteBasisWeight?: string | null;
  middlePaperType?: string | null;
  middleBasisWeight?: string | null;
  flute2PaperType?: string | null;
  flute2BasisWeight?: string | null;
  middle2PaperType?: string | null;
  middle2BasisWeight?: string | null;
  flute3PaperType?: string | null;
  flute3BasisWeight?: string | null;
  bottomPaperType?: string | null;
  bottomBasisWeight?: string | null;
  runQualityAssessmentResult?: string | null;
  runQaNote?: string | null;
  runBurstStandard?: string | null;
  runCompressionStandard?: string | null;
  runWeightLimitStandard?: string | null;
  runKcgStandard?: string | null;
  runEdgeCrushStandard?: string | null;
  runSlipAngleStandard?: string | null;
  runWaterproofStandard?: string | null;
  runKcgQaSxProposal1?: string | null;
  runFacePaperType?: string | null;
  runFaceBasisWeight?: string | null;
  runFlutePaperType?: string | null;
  runFluteBasisWeight?: string | null;
  runMiddlePaperType?: string | null;
  runMiddleBasisWeight?: string | null;
  runFlute2PaperType?: string | null;
  runFlute2BasisWeight?: string | null;
  runMiddle2PaperType?: string | null;
  runMiddle2BasisWeight?: string | null;
  runFlute3PaperType?: string | null;
  runFlute3BasisWeight?: string | null;
  runBottomPaperType?: string | null;
  runBottomBasisWeight?: string | null;
  runPaperStructures?: QaRunPaperStructure[] | null;
  /** When present (incl. empty array), GET contract supports line-scoped QA. */
  qaLineData?: QaLineDataRow[];
};

/** Per-line R&D row — align OpenAPI when backend ships `rndLineData`. */
export type RndLineDataRow = {
  lineNumber: number;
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
};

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

export type DevelopmentMinutesParticipant = {
  seq: number;
  fullName: string;
  department: string;
  jobTitle?: string | null;
};

export type DevelopmentMinutesPrintPlate = {
  plateNo: number;
  colorSystem?: string | null;
  formulaComposition?: string | null;
  quota?: string | null;
  trame?: string | null;
  anilox?: string | null;
};

export type DevelopmentMinutes = {
  meetingPlace?: string | null;
  meetingDate?: string | null;
  participants?: DevelopmentMinutesParticipant[];
  designNotes?: string | null;
  sampleBoxNotes?: string | null;
  printPlates?: DevelopmentMinutesPrintPlate[];
  finishDieCut?: string | null;
  finishGlue?: string | null;
  finishStaple?: string | null;
  uvCoating?: string | null;
  bundlingMethod?: string | null;
  palletNotes?: string | null;
  shippingNotes?: string | null;
  otherNotes?: string | null;
  meetingConclusion?: string | null;
  /** Production notes edited on the technical R&D sub-form. The API drops unknown payload keys until the contract includes them. */
  fluteKind?: string | null;
  creasing?: string | null;
  sheetSize?: string | null;
  fluteOther?: string | null;
  filmLamination?: string | null;
  payload?: DevelopmentMinutes | null;
  updatedAt?: string | null;
};

export type ExecutorIntakeData = { intakeNote?: string | null };

export type LineItemSalesProductSpec = {
  itemCode?: string | null;
  fgCode?: string | null;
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
};

/** GET aggregate per line (OpenAPI `QuotationLineItem`). */
export type QuotationLineItem = {
  id: string;
  lineNumber: number;
  salesData: LineItemSalesData;
  qaData?: Record<string, unknown> | null;
  rndData?: Record<string, unknown> | null;
  executionData?: LineItemExecutionData | null;
  approvalData?: Record<string, unknown> | null;
};

/**
 * Flat line view for summaries, executor grid, QA hints — not the GET wire shape.
 * Mirrors OpenAPI deprecated `LineItemFlat` / legacy GET responses.
 */
export type LineItemFlatView = {
  id?: string;
  lineNumber: number;
  itemCode?: string | null;
  fgCode?: string | null;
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
  quantity: number;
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
  fgCode?: string | null;
  itemName: string;
  fluteType: string;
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
  layerCount?: number | null;
};

/** GET `/quotations/{code}` wire envelope. Mapped to `QuotationDetailResponse` in the client. */
export type QuotationLandingResponse = {
  quotation: Quotation;
  lineItems: QuotationLineItemSummary[];
};

export type QuotationDetailLineItem = QuotationLineItem | LineItemFlatView | QuotationLineItemSummary;

/** Draft create/update line replace (OpenAPI `LineItemSalesInput`). */
export type LineItemSalesInput = {
  lineNumber?: number;
  itemCode?: string;
  fgCode?: string;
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
export type LineItemConsolidationPatch = {
  id?: string;
  lineNumber: number;
  unitPrice?: number;
  lineRemark?: string | null;
};

/** @deprecated Use `LineItemConsolidationPatch`. */
export type LineItemPriceUpdate = LineItemConsolidationPatch;

export type ExecutorConsolidationData = {
  deliveryTerms?: string | null;
  consolidationNote?: string | null;
  paymentTerms?: string | null;
  vatRate?: number;
  /** Entered by EXECUTOR; never computed from unit price and quantity. */
  finalQuotationValue?: number | null;
};

export type UpdateExecutorConsolidationBody = {
  deliveryTerms?: string | null;
  consolidationNote?: string | null;
  paymentTerms?: string | null;
  vatRate?: number;
  finalQuotationValue?: number;
  lineItems: LineItemConsolidationPatch[];
};

export type DirectorData = {
  directorDecision?: string | null;
  approvalNote?: string | null;
  rejectionReason?: string | null;
  decisionAt?: string | null;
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
  currentCycle: WorkflowCycle | null;
  salesData: SalesData | null;
  qaData: QaData | null;
  rndData: RndData | null;
  executorIntake: ExecutorIntakeData | null;
  executorConsolidation: ExecutorConsolidationData | null;
  directorData: DirectorData | null;
  customerSnapshot: CustomerSnapshot | null;
  developmentMinutes?: DevelopmentMinutes | null;
  lineItems?: QuotationDetailLineItem[];
  tasks: QuotationTask[];
};

export type QuotationAttachment = {
  id: string;
  quotationId: string;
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
    | "fgCode"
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
  salesNote?: string | null;
  deliveryLocation?: string | null;
  desiredDeliveryTime?: string | null;
  additionalRequirements?: string | null;
  printingDescription?: string | null;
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

export type DirectorLineDecisionBody = {
  lineNumber: number;
  decision: "approved" | "rejected";
  approvalNote?: string | null;
  rejectionReason?: string | null;
};

export type DirectorDecisionBody = {
  lines: DirectorLineDecisionBody[];
};

export type SubmitQuotationBody = {
  resubmitReason?: string;
};

export type ResubmitSubmitBody = {
  resubmitReason: string;
};

export type PatchBusinessOutcomeBody = {
  businessOutcome: BusinessOutcome;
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

export function putQuotationLineItemQa(
  code: string,
  lineNumber: number,
  body: QaLineDataRow,
): Promise<QaLineDataRow> {
  return request(`${quotationPath(code)}/line-items/${lineNumber}/qa`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function getQuotationLineItemRnd(code: string, lineNumber: number): Promise<RndLineDataRow> {
  return request<RndLineDataRow>(`${quotationPath(code)}/line-items/${lineNumber}/rnd`);
}

export function putQuotationLineItemRnd(
  code: string,
  lineNumber: number,
  body: RndLineDataRow,
): Promise<RndLineDataRow> {
  return request(`${quotationPath(code)}/line-items/${lineNumber}/rnd`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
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

export function prepareResubmit(code: string): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/resubmit/prepare`, { method: "POST" });
}

export function resubmitSubmit(code: string, body: ResubmitSubmitBody): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/resubmit/submit`, { method: "POST", body: JSON.stringify(body) });
}

export function cloneQuotation(
  code: string,
  body?: { copyAttachmentIds?: string[] },
): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/clone`, { method: "POST", body: JSON.stringify(body ?? {}) });
}

export function patchBusinessOutcome(code: string, body: PatchBusinessOutcomeBody): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/business-outcome`, { method: "PATCH", body: JSON.stringify(body) });
}

export function startTask(code: string, taskType: TaskType): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/tasks/${encodeURIComponent(taskType)}/start`, { method: "POST" });
}

export function completeTask(code: string, taskType: TaskType): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/tasks/${encodeURIComponent(taskType)}/complete`, { method: "POST" });
}

export function updateQaData(code: string, body: QaData): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/qa`, { method: "PUT", body: JSON.stringify(body) });
}

export function updateRndData(code: string, body: RndData): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/rnd`, { method: "PUT", body: JSON.stringify(body) });
}

export function getDevelopmentMinutes(code: string): Promise<DevelopmentMinutes> {
  return request(`${quotationPath(code)}/development-minutes`);
}

export function updateDevelopmentMinutes(code: string, body: DevelopmentMinutes): Promise<DevelopmentMinutes> {
  return request(`${quotationPath(code)}/development-minutes`, { method: "PUT", body: JSON.stringify(body) });
}

export function updateExecutorIntake(code: string, body: ExecutorIntakeData): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/executor/intake`, { method: "PUT", body: JSON.stringify(body) });
}

export function updateExecutorConsolidation(
  code: string,
  body: UpdateExecutorConsolidationBody,
): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/executor/consolidation`, { method: "PUT", body: JSON.stringify(body) });
}

export function directorDecision(code: string, body: DirectorDecisionBody): Promise<QuotationDetailResponse> {
  return request(`${quotationPath(code)}/director/decision`, { method: "POST", body: JSON.stringify(body) });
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

export function listAttachments(
  code: string,
  params: { cycleId?: string; section?: AttachmentSection; lineNumber?: number } = {},
): Promise<{ attachments: QuotationAttachment[] }> {
  return request(`${quotationPath(code)}/attachments${queryString(params)}`);
}

/** @deprecated Route bị bỏ (T05) — T13 xóa hàm và mọi chỗ gọi. */
export function listSalesLineAttachments(
  code: string,
  lineNumber: number,
  params: { page?: number; pageSize?: number } = {},
): Promise<{ attachments: QuotationAttachment[]; page: number; pageSize: number; total: number }> {
  return request(
    `${quotationPath(code)}/line-items/${lineNumber}/attachments/sales${queryString(params)}`,
  );
}

export function presignAttachment(
  code: string,
  body: { fileName: string; mimeType: string; section: AttachmentSection; size: number },
): Promise<{ uploadUrl: string; storageKey: string; expiresInSeconds: number }> {
  return request(`${quotationPath(code)}/attachments/presign`, { method: "POST", body: JSON.stringify(body) });
}

export function confirmAttachment(
  code: string,
  body: { fileName: string; mimeType: string; section: AttachmentSection; size: number; storageKey: string },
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
): Promise<QuotationAttachment> {
  const presign = await presignAttachment(code, {
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    section,
    size: file.size,
  });
  const upload = await fetch(presign.uploadUrl, {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
  if (!upload.ok) {
    throw new QuotationsApiError(upload.status, "INTERNAL_ERROR", "Không thể tải tệp lên S3.");
  }
  const confirmed = await confirmAttachment(code, {
    fileName: file.name,
    mimeType: file.type || "application/octet-stream",
    section,
    size: file.size,
    storageKey: presign.storageKey,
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
  "Each line item requires inner or outer dimensions (all three sides > 0).":
    "Mỗi dòng cần quy cách lọt lòng hoặc phủ bì (đủ 3 cạnh > 0).",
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
  if (/^Customer not found or not assigned to you\./.test(trimmed)) {
    return "Khách hàng không tồn tại hoặc không thuộc phạm vi Sales của bạn.";
  }
  return trimmed;
}

export function quotationsErrorMessage(error: unknown): string {
  if (!(error instanceof QuotationsApiError)) return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
  if (error.code === "VALIDATION_ERROR") {
    return (
      localizeQuotationValidationMessage(error.message) ||
      "Dữ liệu không hợp lệ. Kiểm tra các trường bắt buộc."
    );
  }
  if (error.code === "FORBIDDEN") return "Bạn không có quyền thực hiện thao tác này.";
  if (error.code === "UNAUTHORIZED") return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (error.code === "NOT_FOUND") return "Không tìm thấy báo giá.";
  if (error.code === "CONFLICT") return error.message || "Dữ liệu đã thay đổi. Vui lòng tải lại.";
  if (error.code === "NETWORK") return error.message;
  return error.message || "Không thể hoàn tất thao tác. Vui lòng thử lại.";
}
