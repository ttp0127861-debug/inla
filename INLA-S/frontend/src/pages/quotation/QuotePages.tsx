import { useDraftSavedListener } from "../../lib/draftSaveQueue";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  completeTask,
  directorDecision,
  getQuotation,
  getQuotationHistory,
  QuotationsApiError,
  listAttachments,
  listQuotations,
  type QuotationTableRow,
  listRevisions,
  quotationsErrorMessage,
  updateExecutorConsolidation,
  getDevelopmentMinutes,
  updateDevelopmentMinutes,
  saveQuotationQa,
  updateRndData,
  uploadAttachmentFile,
  deleteAttachment,
  type DevelopmentMinutes,
  type QaRunPaperStructure,
  type DevelopmentMinutesPrintPlate,
  type BusinessOutcome,
  type CycleType,
  type QuotationAttachment,
  type WorkflowStatus,
  type WorkflowEvent,
} from "../../api/quotations";
import { useAuth } from "../../auth/AuthContext";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { Button } from "../../components/ui/Button";
import { Card, DataTable, PageTitle } from "../../components/ui/DataTable";
import { ListEmptyState, ListSkeleton } from "../../components/ui/ListPanelState";
import {
  QuoteApprovalTabLoading,
  QuoteConsolidationTabLoading,
  QuoteFilesTabLoading,
  QuoteQaTabLoading,
} from "./quotationTabLoading";
import { FILTER_EMPTY_HINT, SkeletonBar } from "../../components/ui/Skeleton";
import {
  clearQuotationLineSalesCache,
  fetchQuotationLineSalesCached,
  peekQuotationLineSales,
} from "../../lib/quotationLineSalesCache";
import {
  clearQuotationLineQaCache,
  fetchQuotationLineQaCached,
  peekQuotationLineQa,
  primeQuotationLineQaCache,
} from "../../lib/quotationLineQaCache";
import {
  clearQuotationLineRndCache,
  fetchQuotationLineRndCached,
  serverSupportsPerLineRndFetch,
  shouldAttemptPerLineRndFetch,
} from "../../lib/quotationLineRndCache";
import { QaLineItemsTable } from "./QaLineItemsTable";
import { QuoteLinePrintMenu } from "./QuoteLinePrintMenu";
import {
  QA_BURST_COMPRESSION_UNIT,
  QA_COMPRESSION_UNIT,
  QA_EDGE_CRUSH_UNIT,
  QA_SLIP_ANGLE_UNIT,
  QA_WEIGHT_UNIT,
  QaMetricSalesField,
} from "./QaMetricSalesField";
import { QaSalesField } from "./qaRndFieldChrome";
import { FieldSalesInfoButton } from "../../components/ui/FieldSalesInfoButton";
import { MOISTURE_RESISTANCE_NONE, MOISTURE_RESISTANCE_OPTIONS } from "../../lib/bm02ProductionOptions";
import { salesReferenceForPaperStructures, salesReferenceForQaField } from "../../lib/qaSalesFieldReference";
import { Bm02SubSelect, InputWithInlineSuffix } from "./Bm02LineItemsView";
import { PrintOnlyFieldLabel } from "../../components/ui/formControlChrome";
import { RndFluteKindField } from "./RndFluteKindField";
import { PalletDiagramBlock } from "./PalletDiagramBlock";
import { LineCollapseToggle, qaRndAnalysisToggleClass, qaRndFakeLinkLabelClass, qaRndNestedSectionToggleClass } from "./quoteQaShared";
import { patchQaLine, patchRndLine, PRINT_TITLES } from "./quoteQaHelpers";
import {
  putQuotationLineItemRnd,
  type QuotationLineItemSales,
} from "../../api/quotations";
import { AttachmentUploadWizard } from "../../components/ui/AttachmentUploadWizard";
import { QUOTATION_ATTACHMENT_MAX_FILES } from "../../lib/quotationAttachmentUpload";
import { Field } from "../../components/ui/Field";
import { EditableOrViewField, ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";
import { qaIcons } from "../../components/ui/fieldIcons";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { businessOutcomeLabel, workflowStatusLabel } from "../../lib/quotationLabels";
import {
  resolvedLineItems,
  isNestedQuotationLineItem,
  mergeSalesDetailIntoLineItem,
  totalLineItemQuantity,
} from "../../lib/lineItems";
import {
  type QaLinePayload,
  type RndLinePayload,
  emptyRunPaperStructure,
  buildQaLineState,
  buildQaSavedSignatures,
  composeQaLinePayload,
  qaSavedLinePayload,
  qaLineSignature,
  qaLayerCount,
  QA_MAX_PAPER_STRUCTURES,
  buildRndLineState,
  rndLineCostsByLine,
  mergeRndLinePayloadFromPerLineGet,
  qaSaveBody,
  rndDataFromLinePayloads,
  rndLinePayloadToApiRow,
  qaLineFormEditable,
  rndLineFormEditable,
  serverSupportsRndLinePersist,
  validateQaLines,
  validateRndLines,
} from "../../lib/qaRndLineData";
import { PriceFormatGrid } from "./PriceFormatGrid";
import { consolidationLinePayload, missingUnitPriceLines, pricesFromLineItems } from "./priceFormatGridPayload";
import { quoteHref, useQuotationContext, useQuotationDetail, useQuotationDetailWhenReady } from "./quotationContext";
import { QuotationLayout } from "./QuotationLayout";
import { QuoteRequestViewLoading } from "./QuoteRequestViewLoading";
import { QuotationCloneCell, QuotationCodeLink, QuotationDeleteDraftDialog, QuotationDraftDeleteCell } from "./quotationListUi";
import { businessOutcomeListCell } from "./quotationListHelpers";
import { quotationDisplayCustomerName } from "../../lib/quotationMappers";
import {
  canDirectorDecide,
  canEditConsolidationForm,
  canEditQaRndForm,
  canAddQaPaperStructure,
  canUploadRndFiles,
  viewerIsAdmin,
  viewerIsSales,
} from "../../lib/quotationAccess";
import { nullIfBlank } from "./sales/salesDraftFormModel";
import { SaleQuoteForm } from "./sales/SaleQuoteForm";
import { SaleViewForm } from "./sales/SaleViewForm";
import { isAdmin } from "./quoteGroups";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN");
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Notice({ tone, children, testId }: { tone: "error" | "info" | "ok"; children: string; testId?: string }) {
  const toneClass =
    tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : tone === "ok" ? "bg-[#f0fdf4] text-[#166534]" : "bg-[#eff6ff] text-[var(--color-text-body)]";
  return (
    <p className={`mb-4 whitespace-pre-line rounded-[var(--radius-sm)] p-3 text-sm ${toneClass}`} data-testid={testId}>
      {children}
    </p>
  );
}

type ListFilters = {
  q: string;
  workflowStatus: string;
  businessOutcome: string;
  cycleType: string;
};

const emptyFilters: ListFilters = { q: "", workflowStatus: "", businessOutcome: "", cycleType: "" };

export function QuoteListPage() {
  const { user } = useAuth();
  const showClone = viewerIsAdmin(user);
  const showCreate = viewerIsSales(user);
  const [rows, setRows] = useState<QuotationTableRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ code: string } | null>(null);
  const [draft, setDraft] = useState<ListFilters>(emptyFilters);
  const [applied, setApplied] = useState<ListFilters>(emptyFilters);

  // Bộ lọc áp dụng đổi → bật lại loading ngay trong render, không set trong effect.
  const [loadingFor, setLoadingFor] = useState(applied);
  if (loadingFor !== applied) {
    setLoadingFor(applied);
    setLoading(true);
    setError(null);
  }

  const [reloadTick, setReloadTick] = useState(0);
  useDraftSavedListener(() => setReloadTick((n) => n + 1));

  useEffect(() => {
    let active = true;
    listQuotations({
      q: applied.q || undefined,
      workflowStatus: (applied.workflowStatus || undefined) as WorkflowStatus | undefined,
      businessOutcome: (applied.businessOutcome || undefined) as BusinessOutcome | undefined,
      cycleType: (applied.cycleType || undefined) as CycleType | undefined,
      pageSize: 50,
    })
      .then((result) => {
        if (!active) return;
        setRows(result.quotations);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applied, reloadTick]);

  return (
    <>
      <PageTitle
        title="Danh sách báo giá"
        aside={
          showClone || showCreate ? (
            <div className="flex gap-2">
              {showClone ? (
                <Button to="/quotations/clone" variant="secondary">
                  Sao chép (Clone)
                </Button>
              ) : null}
              {showCreate ? <Button to="/quotations/new">+ Tạo báo giá mới</Button> : null}
            </div>
          ) : undefined
        }
      />
      <Card className="mb-4">
        <div className="grid gap-3 lg:grid-cols-[1.4fr_repeat(3,160px)_auto_auto]">
          <input
            placeholder="Tìm theo Mã BG, Tên khách hàng..."
            className="h-10 rounded border border-[var(--color-input-border)] px-3 text-sm"
            value={draft.q}
            onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value }))}
          />
          <select
            className="h-10 rounded border px-2 text-sm"
            value={draft.workflowStatus}
            onChange={(e) => setDraft((d) => ({ ...d, workflowStatus: e.target.value }))}
          >
            <option value="">Trạng thái quy trình</option>
            {(
              [
                "draft",
                "qa_rnd_review",
                "executor_consolidation",
                "director_review",
                "approved",
                "rejected",
                "cancelled",
              ] as WorkflowStatus[]
            ).map((value) => (
              <option key={value} value={value}>
                {workflowStatusLabel(value)}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded border px-2 text-sm"
            value={draft.businessOutcome}
            onChange={(e) => setDraft((d) => ({ ...d, businessOutcome: e.target.value }))}
          >
            <option value="">Kết quả</option>
            {(["not_updated", "sent_to_customer", "won", "lost"] as BusinessOutcome[]).map((value) => (
              <option key={value} value={value}>
                {businessOutcomeLabel(value)}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded border px-2 text-sm"
            value={draft.cycleType}
            onChange={(e) => setDraft((d) => ({ ...d, cycleType: e.target.value }))}
          >
            <option value="">Loại vòng</option>
            <option value="new">NEW</option>
            <option value="re_submit">RE_SUBMIT</option>
          </select>
          <Button onClick={() => setApplied({ ...draft })}>Lọc</Button>
          <Button variant="text" onClick={() => { setDraft(emptyFilters); setApplied(emptyFilters); }}>
            Đặt lại
          </Button>
        </div>
      </Card>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <DataTable
        loading={loading}
        emptyHint={FILTER_EMPTY_HINT}
        skeletonCells={["link", "barWide", "pill", "barNarrow", "barNarrow", "barNarrow", "bar"]}
        columns={[
          "Mã Báo giá",
          "Khách hàng",
          "Trạng thái quy trình",
          "Kết quả",
          "Sales phụ trách",
          "Ngày tạo",
          "",
        ]}
        rows={(rows ?? []).map((row) => [
          <QuotationCodeLink key={`${row.code}-code`} quotation={row} user={user} />,
          quotationDisplayCustomerName(row),
          <WorkflowStatusBadge key={`${row.code}-wf`} status={row.workflowStatus} />,
          <span key={`${row.code}-bo`}>{businessOutcomeListCell(row)}</span>,
          row.salesOwnerUsername,
          formatDate(row.createdAt),
          <span key={`${row.code}-actions`} className="inline-flex items-center justify-end gap-1">
            <QuotationCloneCell quotation={row} user={user} />
            <QuotationDraftDeleteCell
              quotation={row}
              user={user}
              onRequestDelete={(code) => setDeleteTarget({ code })}
            />
          </span>,
        ])}
      />
      <QuotationDeleteDraftDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(code) => setRows((prev) => (prev ? prev.filter((row) => row.code !== code) : prev))}
      />
    </>
  );
}

export function QuoteCreatePage() {
  const [search] = useSearchParams();
  const initialCustomerCode = search.get("customer")?.trim() || undefined;
  return <SaleQuoteForm mode="create" initialCustomerCode={initialCustomerCode} />;
}

export function QuoteEditPage() {
  return <SaleQuoteForm mode="edit" />;
}

export function QuoteChrome({ children }: { children: ReactNode }) {
  return <QuotationLayout>{children}</QuotationLayout>;
}

export function QuoteDefaultDetailPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteRequestViewLoading />;
  }
  return <QuoteRequestPage />;
}

export function QuoteRequestPage() {
  return <SaleViewForm />;
}

export { SaleQuoteForm } from "./sales/SaleQuoteForm";
export { SaleViewForm } from "./sales/SaleViewForm";

function RoleActionBar({
  onSave,
  onComplete,
  canSave,
  saveVisible = canSave,
  canComplete,
  pending,
  saveTestId,
}: {
  onSave: () => void;
  onComplete: () => void;
  canSave: boolean;
  /** Hiện nút Lưu (tắt khi `!canSave`). Mặc định chỉ hiện khi lưu được. */
  saveVisible?: boolean;
  canComplete: boolean;
  pending: boolean;
  /** `data-testid` của nút Lưu (SIT). */
  saveTestId?: string;
}) {
  return (
    <div className="print-hide mt-6 flex justify-end gap-3">
      {canComplete ? (
        <Button variant="secondary" disabled={pending} onClick={onComplete}>
          Hoàn thành
        </Button>
      ) : null}
      {saveVisible ? (
        <Button disabled={pending || !canSave} onClick={onSave} testId={saveTestId}>
          Lưu
        </Button>
      ) : null}
    </div>
  );
}

function QaRunPaperStructures({
  lineNumber,
  sets,
  layerCount,
  salesReference,
  disabled,
  loading = false,
  onChange,
}: {
  /** Dòng báo giá, chỉ dùng cho `data-testid` (SIT). */
  lineNumber: number;
  sets: QaRunPaperStructure[];
  /** N của dòng Sales; form hiện N cột lớp (mặc định 7 khi chưa có N hợp lệ). */
  layerCount: number | null;
  /** Kết cấu khách yêu cầu (`paperStructure1..N`), cùng nội dung cho mọi ⓘ. */
  salesReference: string;
  disabled: boolean;
  /** Dòng đang tải: shimmer thay ô lớp giấy, ⓘ hiện nhưng chưa bấm được, không thêm/xóa kết cấu. */
  loading?: boolean;
  onChange: (next: QaRunPaperStructure[]) => void;
}) {
  const { user } = useAuth();
  const canAdd = canAddQaPaperStructure(user);
  const layers = qaLayerCount(layerCount) ?? 7;
  const atMax = sets.length >= QA_MAX_PAPER_STRUCTURES;
  const gridStyle = { gridTemplateColumns: `repeat(${layers}, minmax(0, 1fr))` };
  if (loading) {
    return (
      <div className="form-stack">
        <p className={`inline-flex items-center gap-1 text-left ${qaRndFakeLinkLabelClass}`}>
          Kết cấu giấy 1
          <FieldSalesInfoButton
            fieldLabel="Kết cấu giấy 1"
            salesValue={salesReference}
            testId={`qa-paper-info-${lineNumber}-1`}
            disabled
          />
        </p>
        {[qaIcons.paper, qaIcons.flute].map((icon, row) => (
          <div key={row} className="form-grid form-grid--tight items-center" style={gridStyle}>
            {Array.from({ length: layers }, (_, index) => (
              <ViewOnlyFieldValueLoading
                key={index}
                label={`Lớp sóng ${index + 1} — ${row === 0 ? "loại giấy" : "định lượng"}`}
                icon={icon}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }
  const updateSet = (setIndex: number, patch: Partial<QaRunPaperStructure>) => {
    onChange(sets.map((item, index) => (index === setIndex ? { ...item, ...patch } : item)));
  };
  return (
    <div className="form-stack">
      {sets.map((set, setIndex) => (
        <div key={setIndex} className="form-stack" data-testid={`qa-paper-set-${lineNumber}-${setIndex + 1}`}>
          <div className="flex items-center justify-between gap-3">
            <p className={`inline-flex items-center gap-1 text-left ${qaRndFakeLinkLabelClass}`}>
              Kết cấu giấy {setIndex + 1}
              <FieldSalesInfoButton
                fieldLabel={`Kết cấu giấy ${setIndex + 1}`}
                salesValue={salesReference}
                testId={`qa-paper-info-${lineNumber}-${setIndex + 1}`}
              />
            </p>
            {!disabled && sets.length > 1 ? (
              <button
                type="button"
                className="print-hide cursor-pointer text-sm font-semibold text-[var(--color-action-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                disabled={disabled}
                data-testid={`qa-paper-remove-${lineNumber}-${setIndex + 1}`}
                onClick={() => onChange(sets.filter((_, index) => index !== setIndex))}
              >
                Xóa
              </button>
            ) : null}
          </div>
          <div className="form-grid form-grid--tight items-center" style={gridStyle}>
            {set.paperTypes.slice(0, layers).map((value, index) => (
              <EditableOrViewField
                key={`type-${index}`}
                viewOnly={disabled}
                label={`Lớp sóng ${index + 1} — loại giấy`}
                testId={`qa-paper-type-${lineNumber}-${setIndex + 1}-${index + 1}`}
                labelOnHover={false}
                icon={qaIcons.paper}
                value={value}
                requiredInside
                onChange={(next) => updateSet(setIndex, { paperTypes: set.paperTypes.map((item, layer) => (layer === index ? next : item)) })}
              />
            ))}
          </div>
          <div className="form-grid form-grid--tight items-center" style={gridStyle}>
            {set.basisWeights.slice(0, layers).map((value, index) => (
              <EditableOrViewField
                key={`weight-${index}`}
                viewOnly={disabled}
                label={`Lớp sóng ${index + 1} — định lượng`}
                testId={`qa-paper-weight-${lineNumber}-${setIndex + 1}-${index + 1}`}
                labelOnHover={false}
                icon={qaIcons.flute}
                value={value}
                requiredInside
                onChange={(next) => updateSet(setIndex, { basisWeights: set.basisWeights.map((item, layer) => (layer === index ? next : item)) })}
              />
            ))}
          </div>
        </div>
      ))}
      {canAdd ? (
        <HoverTooltip title={atMax ? `Tối đa ${QA_MAX_PAPER_STRUCTURES} kết cấu giấy` : "Thêm kết cấu giấy"}>
          <button
            type="button"
            className="print-hide inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--color-action-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Thêm kết cấu giấy"
            disabled={disabled || atMax}
            data-testid={`qa-paper-add-${lineNumber}`}
            onClick={() => onChange([...sets, emptyRunPaperStructure()])}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden>
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
          </button>
        </HoverTooltip>
      ) : null}
    </div>
  );
}

/** Chống thấm + TC: cùng control Sales BM02 (`Bm02SubSelect`, `InputWithInlineSuffix` đơn vị s), kèm ⓘ giá trị Sales. */
function QaMoistureFields({
  lineNumber,
  sales,
  line,
  disabled,
  loading = false,
  moisture,
  tc,
  onPatch,
}: {
  /** Dòng báo giá, chỉ dùng cho `data-testid` (SIT). */
  lineNumber: number;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
  disabled: boolean;
  /** Dòng đang tải: shimmer thay control, ⓘ hiện nhưng chưa bấm được. */
  loading?: boolean;
  moisture: string;
  tc: string;
  onPatch: (patch: Partial<QaLinePayload>) => void;
}) {
  const salesText = salesReferenceForQaField("runMoistureResistance", sales, line);
  const none = moisture === MOISTURE_RESISTANCE_NONE;
  const iconBox = (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
      {qaIcons.water}
    </span>
  );
  return (
    <>
      <div className="form-field w-full text-left" data-testid={`qa-field-runMoistureResistance-${lineNumber}`}>
        <PrintOnlyFieldLabel label="Chống thấm" />
        <span className="flex w-full max-w-[16rem] items-center gap-1.5">
          {iconBox}
          <span className="min-w-0 flex-1">
            {loading ? (
              <SkeletonBar preset="barWide" className="h-5 w-full max-w-none" />
            ) : (
              <Bm02SubSelect
                ariaLabel="Chống thấm"
                value={moisture}
                options={MOISTURE_RESISTANCE_OPTIONS}
                includeEmptyOption={false}
                disabled={disabled}
                onChange={(v) =>
                  onPatch(v === MOISTURE_RESISTANCE_NONE ? { runMoistureResistance: v, runMoistureResistanceTc: "" } : { runMoistureResistance: v })
                }
              />
            )}
          </span>
          <FieldSalesInfoButton fieldLabel="Chống thấm" salesValue={salesText} valueUnitSuffix="" disabled={loading} />
        </span>
      </div>
      <div className="form-field w-full text-left" data-testid={`qa-field-runMoistureResistanceTc-${lineNumber}`}>
        <PrintOnlyFieldLabel label="TC chống thấm" />
        <span className="flex w-full max-w-[12rem] items-center gap-1.5">
          {iconBox}
          <span className="min-w-0 flex-1">
            {loading ? (
              <SkeletonBar preset="barWide" className="h-5 w-full max-w-none" />
            ) : (
              <InputWithInlineSuffix
                suffix="s"
                ariaLabel="TC chống thấm"
                value={none ? "" : tc}
                disabled={disabled || none}
                mode="text"
                onChange={(v) => onPatch({ runMoistureResistanceTc: v })}
              />
            )}
          </span>
          <FieldSalesInfoButton fieldLabel="TC chống thấm" salesValue={salesText} valueUnitSuffix="" disabled={loading} />
        </span>
      </div>
    </>
  );
}

/**
 * Trạng thái tải dữ liệu QA của một dòng (GET Sales nếu chưa có + GET QA). Chưa `loaded` thì form không có ô nhập
 * (shimmer), nên dữ liệu về sau không thể ghi đè chữ người dùng vừa gõ.
 */
type QaLineLoad = { state: "loading" } | { state: "loaded" } | { state: "error"; message: string };

function QaLineFieldsBody({
  row,
  disabled,
  onPatch,
  showPrintTitle,
  forceOpen,
  sales,
  line,
  load,
  onRetry,
}: {
  row: QaLinePayload;
  disabled: boolean;
  onPatch: (patch: Partial<QaLinePayload>) => void;
  showPrintTitle: boolean;
  forceOpen: boolean;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
  load: QaLineLoad;
  onRetry: () => void;
}) {
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const analysisShown = forceOpen || analysisOpen;
  const n = row.lineNumber;
  const loading = load.state === "loading";

  if (load.state === "error") {
    return (
      <div className="form-stack" data-testid={`qa-line-body-${n}`}>
        <Notice tone="error" testId={`qa-line-error-${n}`}>
          {`Không tải được dữ liệu QA dòng ${n}: ${load.message}`}
        </Notice>
        <div>
          <Button variant="secondary" onClick={onRetry} testId={`qa-line-retry-${n}`}>
            Thử lại
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="form-stack" data-testid={`qa-line-body-${n}`} aria-busy={loading || undefined}>
      {showPrintTitle ? <h1 className="print-only mb-4 text-xl font-semibold">{PRINT_TITLES.qa}</h1> : null}
      <div>
        <button
          type="button"
          className={qaRndAnalysisToggleClass}
          onClick={() => setAnalysisOpen((value) => !value)}
          aria-expanded={analysisShown}
          data-testid={`qa-analysis-toggle-${n}`}
        >
          Phân tích QA
          <LineCollapseToggle open={analysisShown} />
        </button>
        {analysisShown ? (
          <div className="form-stack">
            <div className="form-grid form-grid--2 form-grid--tight items-start justify-items-start">
              <QaMetricSalesField
                fieldKey="runBurstStandard"
                sales={sales}
                line={line}
                viewOnly={disabled}
                loading={loading}
                label="Bục"
                testId={`qa-field-runBurstStandard-${n}`}
                required
                requiredInside
                icon={qaIcons.burst}
                unitSuffix={QA_BURST_COMPRESSION_UNIT}
                value={row.runBurstStandard}
                onChange={(v) => onPatch({ runBurstStandard: v })}
              />
              <QaMetricSalesField
                fieldKey="runCompressionStandard"
                sales={sales}
                line={line}
                viewOnly={disabled}
                loading={loading}
                label="Nén"
                testId={`qa-field-runCompressionStandard-${n}`}
                required
                requiredInside
                icon={qaIcons.compression}
                unitSuffix={QA_COMPRESSION_UNIT}
                value={row.runCompressionStandard}
                onChange={(v) => onPatch({ runCompressionStandard: v })}
              />
              <QaMetricSalesField
                fieldKey="runWeightLimitStandard"
                sales={sales}
                line={line}
                viewOnly={disabled}
                loading={loading}
                label="Trọng lượng"
                testId={`qa-field-runWeightLimitStandard-${n}`}
                icon={qaIcons.weight}
                unitSuffix={QA_WEIGHT_UNIT}
                value={row.runWeightLimitStandard}
                onChange={(v) => onPatch({ runWeightLimitStandard: v })}
              />
              <QaMetricSalesField
                fieldKey="runEdgeCrushStandard"
                sales={sales}
                line={line}
                viewOnly={disabled}
                loading={loading}
                label="Nén cạnh"
                testId={`qa-field-runEdgeCrushStandard-${n}`}
                icon={qaIcons.edge}
                unitSuffix={QA_EDGE_CRUSH_UNIT}
                value={row.runEdgeCrushStandard}
                onChange={(v) => onPatch({ runEdgeCrushStandard: v })}
              />
              <QaMetricSalesField
                fieldKey="runEdgeCrushStandard"
                salesInfo={false}
                viewOnly={disabled}
                loading={loading}
                label="Góc trượt"
                testId={`qa-field-runSlipAngleStandard-${n}`}
                icon={qaIcons.angle}
                unitSuffix={QA_SLIP_ANGLE_UNIT}
                value={row.runSlipAngleStandard}
                onChange={(v) => onPatch({ runSlipAngleStandard: v })}
              />
              <QaMoistureFields
                lineNumber={n}
                sales={sales}
                line={line}
                disabled={disabled}
                loading={loading}
                moisture={row.runMoistureResistance}
                tc={row.runMoistureResistanceTc}
                onPatch={onPatch}
              />
            </div>
            <QaSalesField
              fieldKey="runQaNote"
              sales={sales}
              line={line}
              viewOnly={disabled}
              loading={loading}
              label="Ghi chú"
              testId={`qa-field-runQaNote-${n}`}
              as="textarea"
              rows={3}
              icon={qaIcons.note}
              value={row.runQaNote}
              onChange={(v) => onPatch({ runQaNote: v })}
            />
            <QaRunPaperStructures
              lineNumber={n}
              sets={row.runPaperStructures}
              layerCount={row.layerCount}
              salesReference={salesReferenceForPaperStructures(sales, row.layerCount ?? line?.layerCount)}
              disabled={disabled}
              loading={loading}
              onChange={(next) => onPatch({ runPaperStructures: next })}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FormulaTextarea({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    let lastWidth = -1;
    const fit = () => {
      const width = element.clientWidth;
      if (width === lastWidth) return;
      lastWidth = width;
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [value]);
  if (disabled) {
    return (
      <span className="block whitespace-pre-wrap break-words px-2 py-1.5 text-sm leading-5 text-[#111827]">
        {value.trim() || "—"}
      </span>
    );
  }
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      className="box-border block min-h-9 w-full resize-none overflow-hidden rounded border border-[#d1d5db] px-2 py-1.5 text-sm leading-5 break-words whitespace-pre-wrap"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function emptyPrintPlates(): DevelopmentMinutesPrintPlate[] {
  return Array.from({ length: 7 }, (_, index) => ({
    plateNo: index + 1,
    colorSystem: "",
    formulaComposition: "",
    quota: "",
    trame: "",
    anilox: "",
  }));
}

function platesOf(minutes: DevelopmentMinutes | null): DevelopmentMinutesPrintPlate[] {
  const byNo = new Map((minutes?.printPlates ?? []).map((plate) => [plate.plateNo, plate]));
  return emptyPrintPlates().map((plate) => ({ ...plate, ...byNo.get(plate.plateNo) }));
}

function flattenMinutes(raw: DevelopmentMinutes | null | undefined): DevelopmentMinutes {
  if (!raw) return {};
  const nested = raw.payload && typeof raw.payload === "object" ? raw.payload : {};
  const { payload: _payload, updatedAt: _updatedAt, ...top } = raw;
  const merged: DevelopmentMinutes = { ...nested };
  for (const [key, value] of Object.entries(top)) {
    if (value !== undefined && value !== null) (merged as Record<string, unknown>)[key] = value;
  }
  delete merged.payload;
  delete merged.updatedAt;
  return merged;
}

function minutesToApi(minutes: DevelopmentMinutes): DevelopmentMinutes {
  return {
    meetingPlace: minutes.meetingPlace ?? null,
    meetingDate: minutes.meetingDate ?? null,
    payload: {
      participants: minutes.participants,
      printPlates: platesOf(minutes),
      designNotes: minutes.designNotes ?? null,
      sampleBoxNotes: minutes.sampleBoxNotes ?? null,
      finishDieCut: minutes.finishDieCut ?? null,
      finishGlue: minutes.finishGlue ?? null,
      finishStaple: minutes.finishStaple ?? null,
      uvCoating: minutes.uvCoating ?? null,
      bundlingMethod: minutes.bundlingMethod ?? null,
      palletNotes: minutes.palletNotes ?? null,
      shippingNotes: minutes.shippingNotes ?? null,
      otherNotes: minutes.otherNotes ?? null,
      meetingConclusion: minutes.meetingConclusion ?? null,
      fluteKind: minutes.fluteKind ?? null,
      creasing: minutes.creasing ?? null,
      sheetSize: minutes.sheetSize ?? null,
      fluteOther: minutes.fluteOther ?? null,
      filmLamination: minutes.filmLamination ?? null,
    },
  };
}

function RndMinutesFields({
  minutes,
  disabled,
  onPatch,
  onPlate,
  forceOpen = false,
  sales,
  line,
}: {
  minutes: DevelopmentMinutes | null;
  disabled: boolean;
  onPatch: (patch: Partial<DevelopmentMinutes>) => void;
  onPlate: (plateNo: number, field: keyof DevelopmentMinutesPrintPlate, value: string) => void;
  forceOpen?: boolean;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
}) {
  const [fluteOpen, setFluteOpen] = useState(false);
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [platesOpen, setPlatesOpen] = useState(false);
  const fluteShown = forceOpen || fluteOpen;
  const platesShown = forceOpen || platesOpen;
  const finishedShown = forceOpen || finishedOpen;
  const trameOptions = Array.from({ length: 11 }, (_, index) => String(50 + index * 5));
  return (
    <div className="form-stack">
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          onClick={() => setFluteOpen((value) => !value)}
          aria-expanded={fluteShown}
        >
          Sóng
          <LineCollapseToggle open={fluteShown} />
        </button>
        {fluteShown ? (
          <div className="form-stack">
            <div className="form-grid form-grid--tight items-center md:grid-cols-3">
              <RndFluteKindField
                viewOnly={disabled}
                icon={qaIcons.flute}
                value={minutes?.fluteKind ?? ""}
                sales={sales}
                line={line}
                onChange={(v) => onPatch({ fluteKind: v })}
              />
              <EditableOrViewField viewOnly={disabled} label="Cán lằn" icon={qaIcons.crease} value={minutes?.creasing ?? ""} onChange={(v) => onPatch({ creasing: v })} />
              <EditableOrViewField viewOnly={disabled} label="Kích thước tấm" icon={qaIcons.sheet} value={minutes?.sheetSize ?? ""} onChange={(v) => onPatch({ sheetSize: v })} />
            </div>
            <EditableOrViewField
              viewOnly={disabled}
              label="Khác"
              icon={qaIcons.note}
              as="textarea"
              rows={2}
              value={minutes?.fluteOther ?? ""}
              onChange={(v) => onPatch({ fluteOther: v })}
            />
          </div>
        ) : null}
      </div>
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          onClick={() => setPlatesOpen((value) => !value)}
          aria-expanded={platesShown}
        >
          In ấn P1–P7
          <LineCollapseToggle open={platesShown} />
        </button>
        {platesShown ? (
          <div className="form-stack">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                  <col className="w-14" />
                  <col className="w-[calc(15ch+1.5rem)]" />
                  <col />
                  <col className="w-[calc(18ch+1.5rem)]" />
                  <col className="w-28" />
                  <col className="w-24" />
                </colgroup>
                <thead>
                  <tr className="bg-[#faf7f4] text-left text-xs text-[var(--color-text-muted)]">
                    <th className="border border-[var(--color-border)] px-2 py-2">TT</th>
                    <th className="border border-[var(--color-border)] px-2 py-2">Mã mực</th>
                    <th className="border border-[var(--color-border)] px-2 py-2">Thành phần công thức</th>
                    <th className="border border-[var(--color-border)] px-2 py-2">Định mức</th>
                    <th className="border border-[var(--color-border)] px-2 py-2">Trame</th>
                    <th className="border border-[var(--color-border)] px-2 py-2">Anilox</th>
                  </tr>
                </thead>
                <tbody>
                  {platesOf(minutes).map((plate) => {
                    const trameValue = plate.trame ?? "";
                    const trameChoices = trameOptions.includes(trameValue) || trameValue === "" ? trameOptions : [trameValue, ...trameOptions];
                    return (
                      <tr key={plate.plateNo}>
                        <td className="border border-[var(--color-border)] px-2 py-2 font-medium">P{plate.plateNo}</td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm">{plate.colorSystem?.trim() || "—"}</span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              value={plate.colorSystem ?? ""}
                              onChange={(e) => onPlate(plate.plateNo, "colorSystem", e.target.value)}
                            />
                          )}
                        </td>
                        <td className="border border-[var(--color-border)] p-1 align-top">
                          <FormulaTextarea
                            value={plate.formulaComposition ?? ""}
                            disabled={disabled}
                            onChange={(value) => onPlate(plate.plateNo, "formulaComposition", value)}
                          />
                        </td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm">{plate.quota?.trim() || "—"}</span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              value={plate.quota ?? ""}
                              onChange={(e) => onPlate(plate.plateNo, "quota", e.target.value)}
                            />
                          )}
                        </td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm">{trameValue.trim() || "—"}</span>
                          ) : (
                          <select
                            className="h-9 w-full rounded border border-[#d1d5db] px-1 text-sm"
                            value={trameValue}
                            onChange={(e) => onPlate(plate.plateNo, "trame", e.target.value)}
                          >
                            <option value="">—</option>
                            {trameChoices.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                          )}
                        </td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm">{plate.anilox?.trim() || "—"}</span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              inputMode="numeric"
                              maxLength={4}
                              value={plate.anilox ?? ""}
                              onChange={(e) => onPlate(plate.plateNo, "anilox", e.target.value.replace(/\D/g, "").slice(0, 4))}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <EditableOrViewField
              viewOnly={disabled}
              label="Khác"
              icon={qaIcons.note}
              as="textarea"
              rows={2}
              value={minutes?.otherNotes ?? ""}
              onChange={(v) => onPatch({ otherNotes: v })}
            />
          </div>
        ) : null}
      </div>
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          onClick={() => setFinishedOpen((value) => !value)}
          aria-expanded={finishedShown}
        >
          Thành phẩm
          <LineCollapseToggle open={finishedShown} />
        </button>
        {finishedShown ? (
          <div className="form-stack">
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField viewOnly={disabled} label="Dán" icon={qaIcons.glue} value={minutes?.finishGlue ?? ""} onChange={(v) => onPatch({ finishGlue: v })} />
              <EditableOrViewField viewOnly={disabled} label="Ghim" icon={qaIcons.staple} value={minutes?.finishStaple ?? ""} onChange={(v) => onPatch({ finishStaple: v })} />
            </div>
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField viewOnly={disabled} label="Bế" icon={qaIcons.box} value={minutes?.finishDieCut ?? ""} onChange={(v) => onPatch({ finishDieCut: v })} />
              <EditableOrViewField viewOnly={disabled} label="Cán màng" icon={qaIcons.film} value={minutes?.filmLamination ?? ""} onChange={(v) => onPatch({ filmLamination: v })} />
            </div>
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField
                viewOnly={disabled}
                label="Cách bó cột"
                icon={qaIcons.bundle}
                as="textarea"
                rows={2}
                value={minutes?.bundlingMethod ?? ""}
                onChange={(v) => onPatch({ bundlingMethod: v })}
              />
              <EditableOrViewField
                viewOnly={disabled}
                label="Đóng pallet"
                icon={qaIcons.pallet}
                as="textarea"
                rows={2}
                value={minutes?.palletNotes ?? ""}
                onChange={(v) => onPatch({ palletNotes: v })}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function RndAttachmentBlock({ lineNumber }: { lineNumber: number }) {
  const { code } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const [files, setFiles] = useState<QuotationAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canUpload = canUploadRndFiles(user);

  const reload = () => {
    const cycleId = detail.quotation.currentCycleId;
    if (!cycleId) return;
    listAttachments(code, { cycleId, section: "rnd", lineNumber })
      .then((result) => setFiles(result.attachments.filter((file) => !file.deletedAt && file.section === "rnd")))
      .catch((loadError: unknown) => setError(quotationsErrorMessage(loadError)));
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, detail.quotation.currentCycleId, lineNumber]);

  const uploadFiles = async (incoming: File[]) => {
    if (!canUpload || incoming.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of incoming) {
        await uploadAttachmentFile(code, file, "rnd", lineNumber);
      }
      reload();
    } catch (uploadError: unknown) {
      setError(quotationsErrorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (attachmentId: string) => {
    if (!canUpload) return;
    setError(null);
    try {
      await deleteAttachment(code, attachmentId);
      reload();
    } catch (deleteError: unknown) {
      setError(quotationsErrorMessage(deleteError));
    }
  };

  const full = files.length >= QUOTATION_ATTACHMENT_MAX_FILES;

  return (
    <div>
      <p className={`mb-2 ${qaRndFakeLinkLabelClass}`}>
        Tệp đính kèm R&D ({files.length}/{QUOTATION_ATTACHMENT_MAX_FILES})
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="print-hide">
        <AttachmentUploadWizard
          currentCount={files.length}
          disabled={!canUpload || uploading}
          uploading={uploading}
          onFilesAccepted={(picked) => void uploadFiles(picked)}
        />
      </div>
      {full ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
          Đã đủ {QUOTATION_ATTACHMENT_MAX_FILES} files. Xóa bớt để tải thêm.
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {files.map((file) => (
            <li key={file.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
              <div>
                <p className="font-semibold">{file.fileName}</p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {file.uploadedBy} · {formatDateTime(file.uploadedAt)}
                </p>
              </div>
              {canUpload ? (
                <button type="button" className="print-hide cursor-pointer text-[var(--color-action-primary)]" onClick={() => void onDelete(file.id)}>
                  Xóa
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RndLineFieldsBody({
  row,
  disabled,
  onPatch,
  minutes,
  minutesDisabled,
  onMinutesPatch,
  onPlate,
  showPrintTitle,
  forceOpen,
  onContentMount,
  sales,
  line,
}: {
  row: RndLinePayload;
  disabled: boolean;
  onPatch: (patch: Partial<RndLinePayload>) => void;
  minutes: DevelopmentMinutes | null;
  minutesDisabled: boolean;
  onMinutesPatch: (patch: Partial<DevelopmentMinutes>) => void;
  onPlate: (plateNo: number, field: keyof DevelopmentMinutesPrintPlate, value: string) => void;
  showPrintTitle: boolean;
  forceOpen: boolean;
  onContentMount?: () => void;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
}) {
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const analysisShown = forceOpen || analysisOpen;

  useEffect(() => {
    if (analysisShown) onContentMount?.();
  }, [analysisShown, onContentMount]);

  return (
    <div className="form-stack">
      {showPrintTitle ? <h1 className="print-only mb-4 text-xl font-semibold">{PRINT_TITLES.rnd}</h1> : null}
      <div>
        <button
          type="button"
          className={qaRndAnalysisToggleClass}
          onClick={() => setAnalysisOpen((value) => !value)}
          aria-expanded={analysisShown}
        >
          Phân tích R&D
          <LineCollapseToggle open={analysisShown} />
        </button>
        {analysisShown ? (
          <div className="form-stack">
      <div className="form-grid form-grid--tight items-center md:grid-cols-4">
        <p className={`pl-10 text-center md:col-start-1 md:row-start-1 ${qaRndFakeLinkLabelClass}`}>Bảng in</p>
        <p className={`pl-10 text-center md:col-start-2 md:row-start-1 ${qaRndFakeLinkLabelClass}`}>Khuôn bế</p>
        <div className="md:col-span-2 md:col-start-3 md:row-start-1" aria-hidden />
        <div className="flex items-center md:col-start-1 md:row-start-2">
          <EditableOrViewField
            viewOnly={disabled}
            label="Bảng in"
            icon={qaIcons.plate}
            alignWithControl
            value={row.layoutCode}
            onChange={(v) => onPatch({ layoutCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-2 md:row-start-2">
          <EditableOrViewField
            viewOnly={disabled}
            label="Khuôn bế"
            icon={qaIcons.die}
            alignWithControl
            value={row.dieCode}
            onChange={(v) => onPatch({ dieCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-1 md:row-start-3">
          <EditableOrViewField
            viewOnly={disabled}
            label="Mã báo giá bảng in"
            icon={qaIcons.note}
            alignWithControl
            value={row.layoutQuoteCode}
            onChange={(v) => onPatch({ layoutQuoteCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-2 md:row-start-3">
          <EditableOrViewField
            viewOnly={disabled}
            label="Mã báo giá khuôn bế"
            icon={qaIcons.note}
            alignWithControl
            value={row.dieQuoteCode}
            onChange={(v) => onPatch({ dieQuoteCode: v })}
          />
        </div>
        <div className="flex min-h-0 flex-col self-stretch md:col-start-3 md:row-start-2 md:row-span-2">
          <EditableOrViewField
            viewOnly={disabled}
            label="Phương án sản xuất"
            required
            requiredInside
            stretch
            icon={qaIcons.plan}
            as="textarea"
            rows={2}
            value={row.productionPlan}
            onChange={(v) => onPatch({ productionPlan: v })}
          />
        </div>
        <div className="flex min-h-0 flex-col md:col-start-4 md:row-start-2 md:row-span-2">
          <EditableOrViewField
            viewOnly={disabled}
            label="Ghi chú kỹ thuật"
            stretch
            icon={qaIcons.note}
            as="textarea"
            rows={2}
            value={row.rndNote}
            onChange={(v) => onPatch({ rndNote: v })}
          />
        </div>
      </div>
      <PalletDiagramBlock
        cartonsPerLayer={row.palletCartonsPerLayer}
        palletLayers={row.palletLayers}
        palletWrapRounds={row.palletWrapRounds}
        disabled={disabled}
        onPatch={onPatch}
      />
      <RndMinutesFields
        minutes={minutes}
        disabled={minutesDisabled}
        onPatch={onMinutesPatch}
        onPlate={onPlate}
        forceOpen={forceOpen}
        sales={sales}
        line={line}
      />
      {line ? <RndAttachmentBlock lineNumber={line.lineNumber} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function QuoteQaPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteQaTabLoading />;
  }
  return <QuoteQaPageBody />;
}

function QuoteQaPageBody() {
  const { code, applyDetail } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const lines = useMemo(() => resolvedLineItems(detail), [detail]);
  const [qaLineRows, setQaLineRows] = useState<QaLinePayload[]>(() =>
    buildQaLineState(detail, (n) => peekQuotationLineQa(code, n)),
  );
  // Chữ ký dữ liệu QA đã lưu theo dòng (chỉ dòng đã biết dữ liệu server). Dirty = form khác bản đã lưu.
  const [qaSavedSignatures, setQaSavedSignatures] = useState<Record<number, string>>(() =>
    buildQaSavedSignatures(detail, (n) => peekQuotationLineQa(code, n)),
  );
  const [rndLineRows, setRndLineRows] = useState<RndLinePayload[]>(() => buildRndLineState(detail));
  // Biên bản nạp khi mở nội dung R&D (loadDevelopmentMinutes); lúc mount luôn là null.
  const [minutes, setMinutes] = useState<DevelopmentMinutes | null>(null);
  const [minutesReady, setMinutesReady] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Set<number>>(() => new Set());
  const [salesByLine, setSalesByLine] = useState<Record<number, QuotationLineItemSales>>({});
  const [dirtyRndLines, setDirtyRndLines] = useState<Set<number>>(() => new Set());
  const developmentMinutesLoadCodeRef = useRef<string | null>(null);
  const prevQuotationCodeRef = useRef<string | null>(null);
  // Promise tải dòng QA theo số dòng (của mã báo giá hiện tại): mở dòng và bấm Lưu dùng chung, không tải hai lần.
  const qaLineLoadsRef = useRef<Map<number, Promise<{ row: QaLinePayload; saved: string }>>>(new Map());
  const [qaLineLoad, setQaLineLoad] = useState<Record<number, QaLineLoad>>({});
  const [printKind, setPrintKind] = useState<"qa" | "rnd" | null>(null);
  const [printLineNumber, setPrintLineNumber] = useState<number | null>(null);

  // Đổi mã báo giá → reset state theo mã ngay trong render; effect chỉ xóa cache và ref.
  const [stateForCode, setStateForCode] = useState(code);
  if (stateForCode !== code) {
    setStateForCode(code);
    setExpandedLines(new Set());
    setSalesByLine({});
    setQaSavedSignatures({});
    setQaLineLoad({});
    setDirtyRndLines(new Set());
    setPrintLineNumber(null);
    setPrintKind(null);
    setMinutesReady(false);
    setMinutes(null);
  }

  useEffect(() => {
    const previous = prevQuotationCodeRef.current;
    if (previous != null && previous !== code) {
      clearQuotationLineSalesCache(previous);
      clearQuotationLineQaCache(previous);
      clearQuotationLineRndCache(previous);
    }
    prevQuotationCodeRef.current = code;
    qaLineLoadsRef.current = new Map();
  }, [code]);

  /** Dữ liệu QA một dòng: Sales dùng lại cache (đã tải ở form Sales hoặc lần trước), chưa có thì GET; rồi GET QA. */
  const loadQaLineData = useCallback(
    async (lineNumber: number) => {
      const base = resolvedLineItems(detail).find((l) => l.lineNumber === lineNumber);
      if (!base) throw new Error(`Không tìm thấy dòng ${lineNumber}.`);
      const rawItem = detail.lineItems?.find((l) => l.lineNumber === lineNumber);
      const hasNested = rawItem != null && isNestedQuotationLineItem(rawItem);
      let lineForQa = base;
      const cachedSales = peekQuotationLineSales(code, lineNumber);
      if (cachedSales) {
        lineForQa = mergeSalesDetailIntoLineItem(base, cachedSales);
      } else if (!hasNested) {
        const sales = await fetchQuotationLineSalesCached(code, lineNumber);
        setSalesByLine((prev) => ({ ...prev, [lineNumber]: sales }));
        lineForQa = mergeSalesDetailIntoLineItem(base, sales);
      }
      const api = await fetchQuotationLineQaCached(code, lineNumber);
      return {
        row: composeQaLinePayload(lineForQa, api),
        saved: qaLineSignature(qaSavedLinePayload(lineForQa, api)),
      };
    },
    [code, detail],
  );

  /**
   * Tải dòng QA một lần (mở dòng, in, hoặc bấm Lưu khi dòng chưa mở dùng chung promise). Dữ liệu chỉ ghi vào form
   * khi tải xong lần đầu; trong lúc tải form hiện shimmer, không có ô nhập. Lỗi → dòng ở trạng thái lỗi, thử lại được.
   */
  const ensureQaLineLoaded = useCallback(
    (lineNumber: number): Promise<{ row: QaLinePayload; saved: string }> => {
      const existing = qaLineLoadsRef.current.get(lineNumber);
      if (existing) return existing;
      const loadCode = code;
      const stillSameQuotation = () => prevQuotationCodeRef.current === loadCode;
      setQaLineLoad((prev) => ({ ...prev, [lineNumber]: { state: "loading" } }));
      const promise = loadQaLineData(lineNumber).then(
        (result) => {
          if (stillSameQuotation()) {
            setQaLineRows((prev) => patchQaLine(prev, lineNumber, result.row));
            setQaSavedSignatures((prev) => ({ ...prev, [lineNumber]: result.saved }));
            setQaLineLoad((prev) => ({ ...prev, [lineNumber]: { state: "loaded" } }));
          }
          return result;
        },
        (loadError: unknown) => {
          if (stillSameQuotation()) {
            qaLineLoadsRef.current.delete(lineNumber);
            setQaLineLoad((prev) => ({
              ...prev,
              [lineNumber]: { state: "error", message: quotationsErrorMessage(loadError) },
            }));
          }
          throw loadError;
        },
      );
      qaLineLoadsRef.current.set(lineNumber, promise);
      return promise;
    },
    [code, loadQaLineData],
  );

  const loadSalesForLine = useCallback(async (lineNumber: number) => {
    const hit = peekQuotationLineSales(code, lineNumber);
    if (hit) {
      setSalesByLine((prev) => ({ ...prev, [lineNumber]: hit }));
      return hit;
    }
    try {
      const sales = await fetchQuotationLineSalesCached(code, lineNumber);
      setSalesByLine((prev) => ({ ...prev, [lineNumber]: sales }));
      return sales;
    } catch {
      return undefined;
    }
  }, [code]);

  const loadPerLineRnd = useCallback(
    async (lineNumber: number) => {
      const rndRow = rndLineRows.find((r) => r.lineNumber === lineNumber);
      if (rndRow && shouldAttemptPerLineRndFetch()) {
        try {
          const api = await fetchQuotationLineRndCached(code, lineNumber);
          setRndLineRows((prev) => {
            const row = prev.find((r) => r.lineNumber === lineNumber);
            if (!row) return prev;
            return patchRndLine(prev, lineNumber, mergeRndLinePayloadFromPerLineGet(row, api));
          });
        } catch {
          /* bulk fallback */
        }
      }
    },
    [code, rndLineRows],
  );

  const hydrateLineOnExpand = useCallback(
    (lineNumber: number) => {
      // Lỗi đã hiện trong dòng (trạng thái `error`), không cần bắt thêm ở đây.
      ensureQaLineLoaded(lineNumber).catch(() => undefined);
      void loadSalesForLine(lineNumber);
      void loadPerLineRnd(lineNumber);
    },
    [ensureQaLineLoaded, loadPerLineRnd, loadSalesForLine],
  );

  const toggleLine = useCallback(
    (lineNumber: number) => {
      const opening = !expandedLines.has(lineNumber);
      setExpandedLines((prev) => {
        const next = new Set(prev);
        if (opening) next.add(lineNumber);
        else next.delete(lineNumber);
        return next;
      });
      // Tải ngoài updater của setState: updater phải thuần (StrictMode gọi hai lần).
      if (opening) hydrateLineOnExpand(lineNumber);
    },
    [expandedLines, hydrateLineOnExpand],
  );

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEditQa = canEditQaRndForm(detail, user, "QA");
  const canEditRnd = canEditQaRndForm(detail, user, "R&D");
  const rndPersistOk = serverSupportsRndLinePersist(detail);
  const qaFormEditable = qaLineFormEditable(detail, canEditQa);
  const rndFormEditable = rndLineFormEditable(detail, canEditRnd);

  // Detail mới → dựng lại dòng QA/R&D ngay trong render.
  const [lineRowsForDetail, setLineRowsForDetail] = useState(detail);
  if (lineRowsForDetail !== detail) {
    setLineRowsForDetail(detail);
    setQaLineRows(buildQaLineState(detail, (n) => peekQuotationLineQa(code, n)));
    setQaSavedSignatures(buildQaSavedSignatures(detail, (n) => peekQuotationLineQa(code, n)));
    setRndLineRows(buildRndLineState(detail));
  }

  useEffect(() => {
    developmentMinutesLoadCodeRef.current = null;
  }, [code]);

  const loadDevelopmentMinutes = useCallback(() => {
    if (developmentMinutesLoadCodeRef.current === code) return;
    developmentMinutesLoadCodeRef.current = code;
    if (detail.developmentMinutes) {
      setMinutes(flattenMinutes(detail.developmentMinutes));
      setMinutesReady(true);
      return;
    }
    setMinutesReady(false);
    void getDevelopmentMinutes(code)
      .then((result) => {
        setMinutes(flattenMinutes(result));
        setMinutesReady(true);
      })
      .catch(() => {
        developmentMinutesLoadCodeRef.current = null;
        setMinutesReady(false);
      });
  }, [code, detail.developmentMinutes]);

  // Danh sách dòng đổi → bỏ số dòng không còn, ngay trong render.
  const [prunedForLines, setPrunedForLines] = useState(lines);
  if (prunedForLines !== lines) {
    setPrunedForLines(lines);
    const nums = new Set(lines.map((l) => l.lineNumber));
    const prune = (prev: Set<number>) => {
      const kept = new Set([...prev].filter((lineNumber) => nums.has(lineNumber)));
      if (kept.size === prev.size && [...prev].every((lineNumber) => kept.has(lineNumber))) return prev;
      return kept;
    };
    setExpandedLines(prune);
    setDirtyRndLines(prune);
  }

  // Form QA hợp lệ: R&D cũng cần điều này để hoàn thành, kể cả khi form QA đang khóa với R&D.
  const qaFormValid = validateQaLines(qaLineRows).length === 0;
  // Dòng QA khác bản đã lưu (kể cả do prefill). Sửa về đúng giá trị cũ → hết dirty.
  const dirtyQaLines = qaLineRows
    .filter((row) => {
      const saved = qaSavedSignatures[row.lineNumber];
      return saved !== undefined && qaLineSignature(row) !== saved;
    })
    .map((row) => row.lineNumber);
  // Lưu QA bật khi có dòng khác bản đã lưu. Luật QA kiểm lúc bấm Lưu trên MỌI dòng (`prepareQaSave`).
  // Dòng chỉ dirty khi đã biết bản đã lưu (GET theo dòng xong), nên không cần cờ hỗ trợ route.
  const canPersistQa = canEditQa && dirtyQaLines.length > 0;
  const canPersistRnd =
    canEditRnd &&
    (rndPersistOk || serverSupportsPerLineRndFetch()) &&
    validateRndLines(rndLineRows).length === 0;
  const canSaveMinutes = canEditRnd && minutesReady && minutes != null;
  // Một task chung QA + R&D: chỉ R&D hoàn thành. Bật khi báo giá ở qa_rnd_review (trong canEditRnd)
  // và form QA + R&D hợp lệ; không xét trạng thái task.
  const canCompleteRnd = canPersistRnd && qaFormValid;

  const patchMinutes = (patch: Partial<DevelopmentMinutes>) => setMinutes((prev) => ({ ...(prev ?? {}), ...patch }));

  const patchPlate = (plateNo: number, field: keyof DevelopmentMinutesPrintPlate, value: string) => {
    setMinutes((prev) => ({
      ...(prev ?? {}),
      printPlates: platesOf(prev).map((plate) => (plate.plateNo === plateNo ? { ...plate, [field]: value } : plate)),
    }));
  };

  const persistMinutes = async () => {
    if (!canSaveMinutes || !minutes) return null;
    await updateDevelopmentMinutes(code, minutesToApi(minutes));
    const fresh = flattenMinutes(await getDevelopmentMinutes(code));
    setMinutes(fresh);
    return fresh;
  };

  /**
   * Trước khi lưu QA: tải mọi dòng chưa mở, rồi kiểm luật QA trên MỌI dòng (giá trị prefill tính là dữ liệu thật).
   * Trả về dòng + danh sách dòng dirty để PUT, hoặc `errors` (không PUT).
   */
  const prepareQaSave = async (): Promise<
    { rows: QaLinePayload[]; dirty: number[]; errors?: undefined } | { errors: string[] }
  > => {
    let rows = qaLineRows;
    const savedSigs = { ...qaSavedSignatures };
    const missing = rows.filter((row) => savedSigs[row.lineNumber] === undefined).map((row) => row.lineNumber);
    for (let index = 0; index < missing.length; index += 4) {
      const batch = missing.slice(index, index + 4);
      const loaded = await Promise.all(
        batch.map(async (lineNumber) => {
          try {
            return { ok: true as const, lineNumber, ...(await ensureQaLineLoaded(lineNumber)) };
          } catch (loadError: unknown) {
            return { ok: false as const, lineNumber, loadError: `Không tải được dữ liệu QA dòng ${lineNumber}: ${quotationsErrorMessage(loadError)}` };
          }
        }),
      );
      const loadErrors: string[] = [];
      for (const item of loaded) {
        if (!item.ok) {
          loadErrors.push(item.loadError);
          continue;
        }
        rows = patchQaLine(rows, item.lineNumber, item.row);
        savedSigs[item.lineNumber] = item.saved;
      }
      if (loadErrors.length > 0) return { errors: loadErrors };
    }
    if (missing.length > 0) {
      setQaLineRows(rows);
      setQaSavedSignatures(savedSigs);
    }
    const errors = validateQaLines(rows);
    if (errors.length > 0) return { errors };
    const dirty = rows
      .filter((row) => savedSigs[row.lineNumber] !== undefined && qaLineSignature(row) !== savedSigs[row.lineNumber])
      .map((row) => row.lineNumber);
    return { rows, dirty };
  };

  const persistQaAndRnd = async (qa?: { rows: QaLinePayload[]; dirty: number[] }): Promise<typeof detail> => {
    let next = detail;
    if (canPersistQa && qa && qa.dirty.length > 0) {
      // Một lần PUT cho mọi dòng: dòng dirty gửi đủ field, dòng khác `includesQaDetail: false` (server giữ nguyên).
      const saved = await saveQuotationQa(code, qaSaveBody(qa.rows, qa.dirty));
      for (const row of saved.lineItems) primeQuotationLineQaCache(code, row.lineNumber, row);
      // Bản đã lưu = response: hết dirty ngay, kể cả khi detail mới chưa dựng lại form.
      const savedRows = saved.lineItems.flatMap((row) => {
        const base = lines.find((l) => l.lineNumber === row.lineNumber);
        return base ? [qaSavedLinePayload(base, row)] : [];
      });
      setQaLineRows((prev) => savedRows.reduce((acc, row) => patchQaLine(acc, row.lineNumber, row), prev));
      setQaSavedSignatures((prev) => {
        const out = { ...prev };
        for (const row of savedRows) out[row.lineNumber] = qaLineSignature(row);
        return out;
      });
      // Detail mới → form dựng lại từ cache vừa ghi, hết dirty (không GET lại từng dòng).
      next = await getQuotation(code);
    }
    if (canPersistRnd) {
      if (serverSupportsPerLineRndFetch() && dirtyRndLines.size > 0) {
        const targets = [...dirtyRndLines];
        for (let index = 0; index < targets.length; index += 4) {
          const batch = targets.slice(index, index + 4);
          await Promise.all(
            batch.map((lineNumber) => {
              const row = rndLineRows.find((r) => r.lineNumber === lineNumber);
              if (!row) return Promise.resolve();
              return putQuotationLineItemRnd(code, lineNumber, rndLinePayloadToApiRow(row));
            }),
          );
        }
        setDirtyRndLines(new Set());
        next = await getQuotation(code);
      } else {
        next = await updateRndData(code, rndDataFromLinePayloads(rndLineRows));
      }
    }
    return next;
  };

  const save = async () => {
    if (!canPersistQa && !canPersistRnd && !canSaveMinutes) return;
    setPending(true);
    setError(null);
    try {
      let qa: { rows: QaLinePayload[]; dirty: number[] } | undefined;
      if (canPersistQa) {
        const prepared = await prepareQaSave();
        if (prepared.errors) {
          setError(prepared.errors.join("\n"));
          return;
        }
        qa = prepared;
      }
      let next = await persistQaAndRnd(qa);
      const savedMinutes = await persistMinutes();
      applyDetail(savedMinutes ? { ...next, developmentMinutes: savedMinutes } : next);
    } catch (saveError: unknown) {
      setError(quotationsErrorMessage(saveError));
    } finally {
      setPending(false);
    }
  };

  const complete = async () => {
    if (!canCompleteRnd) return;
    setPending(true);
    setError(null);
    try {
      await persistQaAndRnd();
      const savedMinutes = await persistMinutes();
      let next = await completeTask(code, "qa_rnd_review");
      if (savedMinutes) next = { ...next, developmentMinutes: savedMinutes };
      applyDetail(next);
    } catch (completeError: unknown) {
      setError(quotationsErrorMessage(completeError));
    } finally {
      setPending(false);
    }
  };

  const tableExpanded =
    printKind != null
      ? new Set(printLineNumber != null ? [printLineNumber] : lines.map((line) => line.lineNumber))
      : expandedLines;

  const startLinePrint = useCallback(
    (kind: "qa" | "rnd", lineNumber: number | null) => {
      if (lineNumber != null) hydrateLineOnExpand(lineNumber);
      // In mọi dòng: dòng QA chưa tải thì tải (form của dòng chưa tải là shimmer).
      else for (const line of lines) ensureQaLineLoaded(line.lineNumber).catch(() => undefined);
      setPrintLineNumber(lineNumber);
      setPrintKind(kind);
      if (kind === "rnd") loadDevelopmentMinutes();
    },
    [ensureQaLineLoaded, hydrateLineOnExpand, lines, loadDevelopmentMinutes],
  );

  const rowPrintMenu = useCallback(
    (lineNumber: number) => (
      <QuoteLinePrintMenu
        lineNumber={lineNumber}
        onPrintQa={(n) => startLinePrint("qa", n)}
        onPrintRnd={(n) => startLinePrint("rnd", n)}
      />
    ),
    [startLinePrint],
  );

  useEffect(() => {
    if (!printKind) return;
    const previousTitle = document.title;
    document.body.dataset.print = printKind;
    document.title = PRINT_TITLES[printKind];
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      document.title = previousTitle;
      delete document.body.dataset.print;
      setPrintKind(null);
      setPrintLineNumber(null);
    };
    window.addEventListener("afterprint", cleanup);
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", cleanup);
    };
  }, [printKind]);

  return (
    <Card>
      {canEditQa && !qaFormEditable ? (
        <div className="mb-4 rounded-[var(--radius-sm)] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <strong className="font-semibold">Chờ API:</strong> GET/PUT QA (bulk hoặc theo dòng) chưa khả dụng — không chỉnh sửa/lưu được.
        </div>
      ) : null}
      {canEditRnd && !rndFormEditable ? (
        <div className="mb-4 rounded-[var(--radius-sm)] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <strong className="font-semibold">Chờ API:</strong> GET/PUT R&D (bulk hoặc theo dòng) chưa khả dụng — không chỉnh sửa/lưu được.
        </div>
      ) : null}

      {error ? <Notice tone="error" testId="qa-error-banner">{error}</Notice> : null}

      <div className="form-stack">
        <section className="form-stack">
          <h2 className="text-base font-semibold text-[var(--color-text-strong)]">Bảng kỹ thuật</h2>
          {lines.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Chưa có dòng hàng.</p>
          ) : (
            <QaLineItemsTable
              lines={lines}
              rows={qaLineRows}
              expanded={tableExpanded}
              onToggleLine={toggleLine}
              renderRowActions={(line) => rowPrintMenu(line.lineNumber)}
              renderExpand={(line, row, lineIndex) => {
                const rndRow = rndLineRows.find((r) => r.lineNumber === line.lineNumber);
                if (!rndRow) return null;
                const singleLinePrint = printLineNumber != null && line.lineNumber === printLineNumber;
                const multiLinePrint = printLineNumber == null && printKind != null;
                const qaShowPrintTitle = printKind === "qa" && (singleLinePrint || (multiLinePrint && lineIndex === 0));
                const rndShowPrintTitle = printKind === "rnd" && (singleLinePrint || (multiLinePrint && lineIndex === 0));
                const qaForceOpen =
                  printKind === "qa" && (printLineNumber == null || line.lineNumber === printLineNumber);
                const rndForceOpen =
                  printKind === "rnd" && (printLineNumber == null || line.lineNumber === printLineNumber);
                return (
                  <div className="form-stack">
                    <div data-print-root="qa">
                      <QaLineFieldsBody
                        row={row}
                        disabled={!qaFormEditable}
                        onPatch={(patch) => setQaLineRows((prev) => patchQaLine(prev, line.lineNumber, patch))}
                        showPrintTitle={qaShowPrintTitle}
                        forceOpen={qaForceOpen}
                        sales={salesByLine[line.lineNumber] ?? peekQuotationLineSales(code, line.lineNumber)}
                        line={line}
                        load={qaLineLoad[line.lineNumber] ?? { state: "loading" }}
                        onRetry={() => hydrateLineOnExpand(line.lineNumber)}
                      />
                    </div>
                    <div data-print-root="rnd" className="mt-4 border-t border-[var(--color-border)] pt-4">
                      <RndLineFieldsBody
                        row={rndRow}
                        disabled={!rndFormEditable}
                        onPatch={(patch) => {
                          setDirtyRndLines((prev) => new Set(prev).add(line.lineNumber));
                          setRndLineRows((prev) => patchRndLine(prev, line.lineNumber, patch));
                        }}
                        minutes={minutes}
                        minutesDisabled={!canEditRnd || !minutesReady}
                        onMinutesPatch={patchMinutes}
                        onPlate={patchPlate}
                        showPrintTitle={rndShowPrintTitle}
                        forceOpen={rndForceOpen}
                        onContentMount={loadDevelopmentMinutes}
                        sales={salesByLine[line.lineNumber] ?? peekQuotationLineSales(code, line.lineNumber)}
                        line={line}
                      />
                    </div>
                  </div>
                );
              }}
            />
          )}
        </section>
      </div>

      <RoleActionBar
        onSave={() => void save()}
        onComplete={() => void complete()}
        canSave={canPersistQa || canPersistRnd || canSaveMinutes}
        saveTestId="qa-save"
        // QA: nút Lưu luôn hiện khi được sửa, chỉ bật khi form khác bản đã lưu và hợp lệ.
        saveVisible={canPersistQa || canPersistRnd || canSaveMinutes || (canEditQa && qaFormEditable)}
        canComplete={canCompleteRnd}
        pending={pending}
      />
    </Card>
  );
}

export function QuoteConsolidationPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteConsolidationTabLoading />;
  }
  return <QuoteConsolidationPageBody />;
}

function QuoteConsolidationPageBody() {
  const { code, applyDetail } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const data = detail.executorConsolidation;
  const lineCosts = useMemo(() => rndLineCostsByLine(detail), [detail]);
  const items = resolvedLineItems(detail);
  const customerName = detail.quotation.customerName ?? detail.customerSnapshot?.customerName ?? "—";
  const [linePrices, setLinePrices] = useState(() => pricesFromLineItems(items));
  const [deliveryTerms, setDeliveryTerms] = useState(data?.deliveryTerms ?? "");
  const [consolidationNote, setConsolidationNote] = useState(data?.consolidationNote ?? "");
  const [finalQuotationValue, setFinalQuotationValue] = useState(
    data?.finalQuotationValue != null ? String(data.finalQuotationValue) : "",
  );
  const [vatRate, setVatRate] = useState(data?.vatRate != null ? String(data.vatRate) : "10");
  const [paymentTerms, setPaymentTerms] = useState(data?.paymentTerms ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = canEditConsolidationForm(detail, user);
  const task = detail.tasks.find((t) => t.taskType === "executor_consolidation");

  const consolidationBody = () => ({
    deliveryTerms,
    consolidationNote,
    paymentTerms,
    vatRate: vatRate === "" ? undefined : Number(vatRate),
    finalQuotationValue: finalQuotationValue === "" ? undefined : Number(finalQuotationValue),
    lineItems: consolidationLinePayload(items, linePrices),
  });

  const save = async () => {
    if (!canEdit) return;
    setPending(true);
    setError(null);
    try {
      const next = await updateExecutorConsolidation(code, consolidationBody());
      applyDetail(next);
      setLinePrices(pricesFromLineItems(resolvedLineItems(next)));
    } catch (saveError: unknown) {
      setError(quotationsErrorMessage(saveError));
    } finally {
      setPending(false);
    }
  };

  const complete = async () => {
    if (!canEdit) return;
    if (missingUnitPriceLines(items, linePrices).length > 0) {
      setError("Vui lòng nhập đơn giá cho tất cả các dòng");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await updateExecutorConsolidation(code, consolidationBody());
      const next = await completeTask(code, "executor_consolidation");
      applyDetail(next);
    } catch (completeError: unknown) {
      setError(quotationsErrorMessage(completeError));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <h2 className="mb-4 font-semibold">Tổng hợp Thông tin & Đơn giá (PRICE-FORMAT)</h2>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <PriceFormatGrid
        items={items}
        customerName={customerName}
        lineCosts={lineCosts}
        prices={linePrices}
        editable={Boolean(canEdit)}
        onPriceChange={(lineNumber, patch) =>
          setLinePrices((prev) => ({ ...prev, [lineNumber]: { ...prev[lineNumber], ...patch } }))
        }
      />
      <div className="mt-4 form-grid form-grid--2">
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Giá trị báo giá cuối"
          iconKind="money"
          required
          value={finalQuotationValue}
          onChange={setFinalQuotationValue}
        />
        <EditableOrViewField viewOnly={!canEdit} label="Thuế VAT (%)" iconKind="number" value={vatRate} onChange={setVatRate} />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Điều khoản thanh toán"
          iconKind="note"
          value={paymentTerms}
          onChange={setPaymentTerms}
        />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Điều kiện giao hàng (EXC-05)"
          iconKind="note"
          as="textarea"
          value={deliveryTerms}
          onChange={setDeliveryTerms}
        />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Ghi chú tổng hợp (EXC-06)"
          iconKind="note"
          as="textarea"
          value={consolidationNote}
          onChange={setConsolidationNote}
        />
      </div>
      <RoleActionBar
        onSave={() => void save()}
        onComplete={() => void complete()}
        canSave={Boolean(canEdit)}
        canComplete={Boolean(canEdit && task?.taskStatus === "in_progress")}
        pending={pending}
      />
    </Card>
  );
}

export function QuoteApprovalPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteApprovalTabLoading />;
  }
  return <QuoteApprovalPageBody />;
}

function QuoteApprovalPageBody() {
  const { code, applyDetail, reload } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const [approvalNote, setApprovalNote] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canDecide = canDirectorDecide(detail, user);
  const consolidation = detail.executorConsolidation;
  const items = resolvedLineItems(detail);

  const decide = async (decision: "approved" | "rejected") => {
    if (!canDecide) return;
    if (decision === "rejected" && !rejectionReason.trim()) {
      setError("Nhập lý do từ chối.");
      return;
    }
    if (items.length === 0) {
      setError("Báo giá chưa có dòng hàng để quyết định.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const next = await directorDecision(code, {
        lines: items.map((item) => ({
          lineNumber: item.lineNumber,
          decision,
          approvalNote: nullIfBlank(approvalNote),
          rejectionReason: decision === "rejected" ? nullIfBlank(rejectionReason) : null,
        })),
      });
      applyDetail(next);
    } catch (decideError: unknown) {
      const message = quotationsErrorMessage(decideError);
      setError(message);
      if (decideError instanceof QuotationsApiError && decideError.code === "CONFLICT") {
        void reload();
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <h2 className="mb-4 font-semibold">Phê duyệt Báo giá</h2>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="form-grid form-grid--tight mb-4 text-sm md:grid-cols-3">
        <div>
          <p className="text-[var(--color-text-muted)]">Số dòng / tổng SL</p>
          <p className="font-semibold">
            {items.length} dòng · {totalLineItemQuantity(items).toLocaleString("vi-VN")} thùng
          </p>
        </div>
        <div>
          <p className="text-[var(--color-text-muted)]">Giá trị báo giá cuối</p>
          <p className="font-semibold">
            {consolidation?.finalQuotationValue != null ? `${consolidation.finalQuotationValue.toLocaleString("vi-VN")} VNĐ` : "—"}
          </p>
        </div>
        <div>
          <p className="text-[var(--color-text-muted)]">VAT</p>
          <p className="font-semibold">{consolidation?.vatRate != null ? `${consolidation.vatRate}%` : "—"}</p>
        </div>
      </div>
      <EditableOrViewField
        viewOnly={!canDecide}
        label="Ý kiến phê duyệt"
        iconKind="note"
        as="textarea"
        value={approvalNote}
        onChange={setApprovalNote}
      />
      <div className="mt-4">
        <EditableOrViewField
          viewOnly={!canDecide}
          label="Lý do từ chối (bắt buộc khi từ chối)"
          iconKind="note"
          as="textarea"
          value={rejectionReason}
          onChange={setRejectionReason}
        />
      </div>
      {canDecide ? (
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="error-outline" disabled={pending} onClick={() => void decide("rejected")}>
            Từ chối báo giá
          </Button>
          <Button disabled={pending} onClick={() => void decide("approved")}>
            Phê duyệt báo giá
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">Chỉ Giám đốc mới có thể phê duyệt hoặc từ chối.</p>
      )}
    </Card>
  );
}

// QUO-06: QA không upload và không xem file; section `qa` cũ không hiển thị ở đâu cả (dữ liệu cũ vẫn giữ).
type UploadSection = "rnd" | "executor_consolidation" | "sales";

const UPLOAD_SECTION_OPTIONS: { value: UploadSection; label: string }[] = [
  { value: "sales", label: "Sales" },
  { value: "rnd", label: "R&D" },
  { value: "executor_consolidation", label: "Tổng hợp" },
];

function uploadSectionsForRole(role: string | undefined): { value: UploadSection; label: string }[] {
  if (role === "QA") return [];
  if (role === "R&D") return UPLOAD_SECTION_OPTIONS.filter((option) => option.value === "rnd");
  return UPLOAD_SECTION_OPTIONS;
}

function defaultUploadSection(role: string | undefined): UploadSection {
  if (role === "R&D") return "rnd";
  return "sales";
}

export function QuoteFilesPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return <QuoteFilesTabLoading />;
  }
  return <QuoteFilesPageBody />;
}

function QuoteFilesPageBody() {
  const { code } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const sectionOptions = uploadSectionsForRole(user?.role);
  const [attachments, setAttachments] = useState<QuotationAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<UploadSection>(() => defaultUploadSection(user?.role));
  const [lineNumber, setLineNumber] = useState<number | null>(null);
  const lineOptions = useMemo(
    () => [
      { value: "", label: "Chọn dòng SKU" },
      ...(detail.lineItems ?? []).map((l) => ({ value: String(l.lineNumber), label: `Dòng ${l.lineNumber}` })),
    ],
    [detail.lineItems],
  );

  const canUpload = user && !isAdmin(user.groups) && sectionOptions.length > 0;

  const reloadFiles = () => {
    setLoading(true);
    const cycleId = detail.quotation.currentCycleId;
    if (!cycleId) {
      setAttachments([]);
      setLoading(false);
      return;
    }
    listAttachments(code, { cycleId })
      .then((result) => {
        setAttachments(result.attachments.filter((a) => !a.deletedAt && a.section !== "qa"));
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
  };

  useEffect(() => {
    reloadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, detail.quotation.currentCycleId]);

  const sectionAttachments = useMemo(
    () => attachments.filter((a) => a.section === section),
    [attachments, section],
  );

  const uploadFiles = async (incoming: File[]) => {
    if (!canUpload || lineNumber == null || incoming.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of incoming) {
        await uploadAttachmentFile(code, file, section, lineNumber);
      }
      reloadFiles();
    } catch (uploadError: unknown) {
      setError(quotationsErrorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (attachmentId: string) => {
    if (!canUpload) return;
    setError(null);
    try {
      await deleteAttachment(code, attachmentId);
      reloadFiles();
    } catch (deleteError: unknown) {
      setError(quotationsErrorMessage(deleteError));
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Tài liệu & Tệp đính kèm</h2>
        <Field
          label="Phân vùng upload"
          as="select"
          options={sectionOptions}
          value={section}
          onChange={(v) => setSection(v as UploadSection)}
        />
        <Field
          label="Dòng SKU"
          as="select"
          options={lineOptions}
          value={lineNumber == null ? "" : String(lineNumber)}
          onChange={(v) => setLineNumber(v ? Number(v) : null)}
        />
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <AttachmentUploadWizard
        currentCount={sectionAttachments.length}
        disabled={!canUpload || uploading || lineNumber == null}
        uploading={uploading}
        onFilesAccepted={(picked) => void uploadFiles(picked)}
      />
      {lineNumber == null ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">Chọn dòng SKU trước khi tải tệp lên.</p>
      ) : null}
      {sectionAttachments.length >= QUOTATION_ATTACHMENT_MAX_FILES ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
          Đã đủ {QUOTATION_ATTACHMENT_MAX_FILES} files cho phân vùng «
          {sectionOptions.find((o) => o.value === section)?.label ?? section}». Xóa bớt để tải thêm.
        </p>
      ) : null}
      {loading ? (
        <ListSkeleton rows={3} title="Tệp đính kèm" />
      ) : attachments.length === 0 ? (
        <ListEmptyState />
      ) : (
        <ul className="mt-4 space-y-2">
          {attachments.map((file) => (
            <li key={file.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
              <div>
                <p className="font-semibold">{file.fileName}</p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {file.section} · {file.uploadedBy} · {formatDateTime(file.uploadedAt)}
                </p>
              </div>
              {canUpload ? (
                <button type="button" className="text-[var(--color-action-primary)]" onClick={() => void onDelete(file.id)}>
                  Xóa
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function QuoteHistoryPage() {
  const { code } = useQuotationContext();
  const [events, setEvents] = useState<WorkflowEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getQuotationHistory(code, { pageSize: 50 })
      .then((result) => {
        if (!active) return;
        setEvents(result.events);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Lịch sử thay đổi & Timeline quy trình</h2>
        <div className="flex gap-2">
          <Button to={quoteHref(code, "revisions")} variant="secondary">
            Mở danh sách phiên bản
          </Button>
          <Button to={quoteHref(code, "sla")} variant="ghost">
            Lịch sử SLA theo Task
          </Button>
        </div>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {loading ? (
        <ListSkeleton rows={5} title="Timeline quy trình" />
      ) : events.length === 0 ? (
        <ListEmptyState />
      ) : (
        <ol className="space-y-4 border-l-2 border-[var(--color-nav-active)] pl-6">
          {events.map((item) => (
            <li key={item.id}>
              <p className="font-semibold">{item.actionType}</p>
              <p className="text-sm text-[var(--color-text-muted)]">
                {formatDateTime(item.actionAt)} · {item.actorUsername} · {item.toStatus ?? item.fromStatus ?? ""}
              </p>
              {item.actionNote ? <p className="text-sm">{item.actionNote}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function QuoteRevisionsPage() {
  const { code } = useQuotationContext();
  const [revisions, setRevisions] = useState<Awaited<ReturnType<typeof listRevisions>>["revisions"]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listRevisions(code)
      .then((result) => {
        setRevisions(result.revisions);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [code]);

  return (
    <Card>
      <h2 className="mb-4 font-semibold">Danh sách phiên bản</h2>
      {loading ? (
        <ListSkeleton rows={4} title="Danh sách phiên bản" />
      ) : revisions.length === 0 ? (
        <ListEmptyState />
      ) : (
        <ul className="divide-y text-sm">
          {revisions.map((rev) => (
            <li key={rev.id} className="py-3">
              <Link to={quoteHref(code, `revisions/${rev.revisionCode}`)} className="font-semibold text-[var(--color-action-primary)]">
                {rev.revisionCode} · {formatDateTime(rev.createdAt)} · {rev.createdBy}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
