import { useUnsavedChangesGuard } from "../../lib/useUnsavedChangesGuard";
import { useDraftSavedListener } from "../../lib/draftSaveQueue";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  completeQaRndTask,
  completeTask,
  getQuotation,
  getQuotationHistory,
  listAttachments,
  listQuotations,
  type QuotationTableRow,
  listRevisions,
  quotationsErrorMessage,
  saveQuotationExecutor,
  saveQuotationQa,
  saveQuotationRnd,
  uploadAttachmentFile,
  deleteAttachment,
  type QaRunPaperStructure,
  type BusinessOutcome,
  type CycleType,
  type QuotationAttachment,
  type RndLineDataRow,
  type LineItem,
  type WorkflowStatus,
  type WorkflowEvent,
} from "../../api/quotations";
import { useAuth } from "../../auth/AuthContext";
import { canViewExecutorPrice } from "../../auth/routeAccess";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { CircleIconButton } from "../../components/ui/CollapsibleSection";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { Card, DataTable, PageTitle } from "../../components/ui/DataTable";
import { ListEmptyState, ListSkeleton } from "../../components/ui/ListPanelState";
import {
  QuoteConsolidationTabLoading,
  QuoteFilesTabLoading,
  QuoteQaTabLoading,
} from "./quotationTabLoading";
import {
  CONSOLIDATION_ACTIONS_HEADER,
  CONSOLIDATION_ACTIONS_WIDTH,
  CONSOLIDATION_COLUMN_HEADERS,
  consolidationPriceHeader,
} from "./consolidationColumns";
import { FILTER_EMPTY_HINT, SkeletonBar } from "../../components/ui/Skeleton";
import {
  fetchQuotationLineSalesCached,
  peekQuotationLineSales,
} from "../../lib/quotationLineSalesCache";
import {
  fetchQuotationLineQaCached,
  peekQuotationLineQa,
  primeQuotationLineQaCache,
} from "../../lib/quotationLineQaCache";
import {
  fetchQuotationLineRndCached,
  peekQuotationLineRnd,
  primeQuotationLineRndCache,
  reloadQuotationLineRndAttachments,
  shouldAttemptPerLineRndFetch,
} from "../../lib/quotationLineRndCache";
import { useFreshLineCaches } from "../../lib/useFreshLineCaches";
import { TechLineItemsTable } from "./TechLineItemsTable";
import { canPrintForm } from "./canPrintForm";
import { PrintTechFormsMenu } from "./PrintFormButton";
import {
  QA_BURST_COMPRESSION_UNIT,
  QA_COMPRESSION_UNIT,
  QA_EDGE_CRUSH_UNIT,
  QA_MOISTURE_TC_UNIT,
  QA_SLIP_ANGLE_UNIT,
  QA_WEIGHT_UNIT,
  QaMetricSalesField,
} from "./QaMetricSalesField";
import { QaSalesField } from "./qaRndFieldChrome";
import { FieldSalesInfoButton } from "../../components/ui/FieldSalesInfoButton";
import { MOISTURE_RESISTANCE_NONE, MOISTURE_RESISTANCE_OPTIONS } from "../../lib/bm02ProductionOptions";
import { salesReferenceForPaperStructures, salesReferenceForQaField } from "../../lib/qaSalesFieldReference";
import { Bm02SubSelect, InputWithInlineSuffix } from "./Bm02LineItemsView";
import { RndFluteKindField } from "./RndFluteKindField";
import { PalletDiagramBlock } from "./PalletDiagramBlock";
import { LineCollapseToggle, qaRndAnalysisToggleClass, qaRndFakeLinkLabelClass, qaRndNestedSectionToggleClass } from "./quoteQaShared";
import { patchQaLine, patchRndLine } from "./quoteQaHelpers";
import type { QuotationLineItemSales } from "../../api/quotations";
import { AttachmentUploadWizard } from "../../components/ui/AttachmentUploadWizard";
import { AttachmentItemCard, AttachmentItemCardSkeleton } from "../../components/ui/AttachmentItemCard";
import { quotationAttachmentMaxFiles } from "../../lib/quotationAttachmentUpload";
import { EditableOrViewField, ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";
import { fieldIcons, qaIcons } from "../../components/ui/fieldIcons";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { businessOutcomeLabel, cycleTypeDisplayLabel, workflowActionLabel, workflowStatusLabel } from "../../lib/quotationLabels";
import {
  resolvedLineItems,
  isNestedQuotationLineItem,
  mergeSalesDetailIntoLineItem,
} from "../../lib/lineItems";
import {
  type QaLinePayload,
  type RndLinePayload,
  type RndPlateField,
  RND_PLATE_COUNT,
  rndClearPlate,
  rndPlateHasData,
  rndInitialPlateCount,
  emptyRunPaperStructure,
  buildQaFormLineState,
  buildQaSavedSignatures,
  composeQaLinePayload,
  qaSavedLinePayload,
  qaLineSignature,
  qaLayerCount,
  QA_MAX_PAPER_STRUCTURES,
  buildRndLineState,
  buildRndSavedSignatures,
  qaSaveBody,
  rndSaveBody,
  rndSavedLinePayload,
  rndLineSignature,
  RND_TRAME_VALUES,
  qaLineFormEditable,
  rndLineFormEditable,
  validateQaLines,
  validateRndLines,
} from "../../lib/qaRndLineData";
import { QaRndExpandableTableShell, type QaRndSummaryColumn } from "./QaRndExpandableTableShell";
import { formatLineOuterDimensions } from "../../lib/lineItems";
import {
  executorCompleteErrors,
  executorHeaderFromSaved,
  executorHeaderSignature,
  executorLineFromSaved,
  executorPriceError,
  executorPriceInput,
  executorLineSignature,
  executorLinesFromItems,
  executorSaveBody,
  executorSaveTypeErrors,
  parseMoneyText,
  setLineRejected,
  type ExecutorHeaderState,
  type ExecutorLineState,
} from "../../lib/executorLineData";
import { quoteHref, useQuotationContext, useQuotationDetail, useQuotationDetailWhenReady } from "./quotationContext";
import { QuoteRequestViewLoading } from "./QuoteRequestViewLoading";
import { QuotationCloneCell, QuotationCodeLink, QuotationDeleteDraftDialog, QuotationDraftDeleteCell } from "./quotationListUi";
import { businessOutcomeListCell } from "./quotationListHelpers";
import { quotationDisplayCustomerName } from "../../lib/quotationMappers";
import { InfiniteListFooter } from "../dashboard/InfiniteListFooter";
import { useInfinitePages } from "../dashboard/useInfinitePages";
import {
  canEditConsolidationForm,
  canEditQaRndForm,
  canAddQaPaperStructure,
  viewerIsSales,
} from "../../lib/quotationAccess";
import { SaleQuoteForm } from "./sales/SaleQuoteForm";
import { SaleViewForm } from "./sales/SaleViewForm";
import { downloadStoredAttachment } from "../../lib/attachmentDownload";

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
    tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : tone === "ok" ? "bg-[#f0fdf4] text-[#166534]" : "bg-[var(--color-action-soft)] text-[var(--color-text-body)]";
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
const QUOTE_LIST_PAGE_SIZE = 50;

export function QuoteListPage() {
  const { user } = useAuth();
  const showCreate = viewerIsSales(user);
  const [deleteTarget, setDeleteTarget] = useState<{ code: string } | null>(null);
  const [draft, setDraft] = useState<ListFilters>(emptyFilters);
  // Object mới → tải lại từ trang 1. `reset`: đổi bộ lọc thì xóa dòng cũ, làm mới thì giữ tới khi có dữ liệu.
  const [query, setQuery] = useState({ filters: emptyFilters, reset: true });
  const applyFilters = (filters: ListFilters) => setQuery({ filters, reset: true });
  const reload = () => setQuery(({ filters }) => ({ filters, reset: false }));
  useDraftSavedListener(reload);

  const list = useInfinitePages<QuotationTableRow>({
    fetchPage: (page, pageSize) =>
      listQuotations({
        q: query.filters.q || undefined,
        workflowStatus: (query.filters.workflowStatus || undefined) as WorkflowStatus | undefined,
        businessOutcome: (query.filters.businessOutcome || undefined) as BusinessOutcome | undefined,
        cycleType: (query.filters.cycleType || undefined) as CycleType | undefined,
        page,
        pageSize,
      }).then((listed) => ({
        items: listed.quotations,
        page: listed.page,
        pageSize: listed.pageSize,
        total: listed.total,
      })),
    getKey: (row) => row.code,
    toErrorMessage: quotationsErrorMessage,
    reloadKey: query,
    resetOnReload: query.reset,
    pageSize: QUOTE_LIST_PAGE_SIZE,
  });

  return (
    <>
      <PageTitle
        title="Danh sách báo giá"
        aside={
          showCreate ? (
            <div className="flex gap-2">
              <Button to="/quotations/new">+ Tạo báo giá mới</Button>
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
                "approved",
                "rejected",
                "closed",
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
            {(["not_updated", "won", "lost"] as BusinessOutcome[]).map((value) => (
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
            <option value="new">{cycleTypeDisplayLabel("new")}</option>
            <option value="re_submit">{cycleTypeDisplayLabel("re_submit")}</option>
          </select>
          <Button onClick={() => applyFilters({ ...draft })}>Lọc</Button>
          <Button variant="text" onClick={() => { setDraft(emptyFilters); applyFilters(emptyFilters); }}>
            Đặt lại
          </Button>
        </div>
      </Card>
      {list.error ? <Notice tone="error">{list.error}</Notice> : null}
      <DataTable
        loading={list.initialLoading}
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
        rows={list.rows.map((row) => [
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
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="quote-list-more"
      />
      <QuotationDeleteDraftDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(code) => {
          list.setRows((prev) => prev.filter((row) => row.code !== code));
          // Xóa làm lệch offset của trang kế → tải lại từ trang 1 để không sót dòng.
          reload();
        }}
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
  completeDisabled = false,
  pending,
  saveTestId,
  completeTestId,
  note,
}: {
  onSave: () => void;
  onComplete: () => void;
  canSave: boolean;
  /** Hiện nút Lưu (tắt khi `!canSave`). Mặc định chỉ hiện khi lưu được. */
  saveVisible?: boolean;
  canComplete: boolean;
  /** Hiện nút Hoàn thành nhưng tắt (vd. form chưa hợp lệ). */
  completeDisabled?: boolean;
  pending: boolean;
  /** `data-testid` của nút Lưu (SIT). */
  saveTestId?: string;
  /** `data-testid` của nút Hoàn thành (SIT). */
  completeTestId?: string;
  /** Ghi chú cạnh thanh nút (vd. ai sẽ hoàn thành bước này). */
  note?: string;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
      {note ? <p className="text-sm text-[var(--color-text-muted)]">{note}</p> : null}
      {canComplete ? (
        <Button variant="secondary" disabled={pending || completeDisabled} onClick={onComplete} testId={completeTestId}>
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

/** Hỏi trước khi xóa dữ liệu đã nhập (bảng in R&D, kết cấu giấy QA). */
function ConfirmRemoveDialog({
  title,
  message,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="text-sm">{message}</p>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="text" onClick={onCancel} testId="confirm-remove-cancel">
          Hủy
        </Button>
        <Button variant="error" onClick={onConfirm} testId="confirm-remove-ok">
          Xóa
        </Button>
      </div>
    </Modal>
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
  /** Kết cấu (đã có dữ liệu) đang chờ xác nhận xóa. */
  const [confirmIndex, setConfirmIndex] = useState<number | null>(null);
  const removeSet = (setIndex: number) => {
    setConfirmIndex(null);
    onChange(sets.filter((_, index) => index !== setIndex));
  };
  const requestRemove = (setIndex: number) => {
    const { paperTypes, basisWeights } = sets[setIndex];
    if ([...paperTypes, ...basisWeights].some((value) => value.trim() !== "")) setConfirmIndex(setIndex);
    else removeSet(setIndex);
  };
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
                className="cursor-pointer text-sm font-semibold text-[var(--color-action-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                disabled={disabled}
                data-testid={`qa-paper-remove-${lineNumber}-${setIndex + 1}`}
                onClick={() => requestRemove(setIndex)}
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
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--color-action-primary)] disabled:cursor-not-allowed disabled:opacity-50"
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
      {!disabled && confirmIndex !== null ? (
        <ConfirmRemoveDialog
          title="Xác nhận xóa kết cấu giấy"
          message={`Loại giấy và định lượng đã nhập của Kết cấu giấy ${confirmIndex + 1} sẽ bị xóa. Thao tác này không thể hoàn tác.`}
          onCancel={() => setConfirmIndex(null)}
          onConfirm={() => removeSet(confirmIndex)}
        />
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
      {disabled && !loading ? (
        // Chỉ xem: cùng kiểu các field QA khác — icon → giá trị → đơn vị liền kề → ⓘ.
        <QaMetricSalesField
          fieldKey="runMoistureResistance"
          viewOnly
          label="TC chống thấm"
          testId={`qa-field-runMoistureResistanceTc-${lineNumber}`}
          icon={qaIcons.water}
          unitSuffix={QA_MOISTURE_TC_UNIT}
          salesUnitSuffix=""
          sales={sales}
          line={line}
          value={none ? "" : tc}
        />
      ) : (
      <div className="form-field w-full text-left" data-testid={`qa-field-runMoistureResistanceTc-${lineNumber}`}>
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
      )}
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
  sales,
  line,
  load,
  onRetry,
}: {
  row: QaLinePayload;
  disabled: boolean;
  onPatch: (patch: Partial<QaLinePayload>) => void;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
  load: QaLineLoad;
  onRetry: () => void;
}) {
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const analysisShown = analysisOpen;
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
  testId,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  /** `data-testid` (SIT). */
  testId?: string;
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
      <span className="block whitespace-pre-wrap break-words px-2 py-1.5 text-sm leading-5 text-[#111827]" data-testid={testId}>
        {value.trim() || "—"}
      </span>
    );
  }
  return (
    <textarea
      ref={ref}
      rows={1}
      data-testid={testId}
      value={value}
      className="box-border block min-h-9 w-full resize-none overflow-hidden rounded border border-[#d1d5db] px-2 py-1.5 text-sm leading-5 break-words whitespace-pre-wrap"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** Sóng, In ấn P1–P7, Thành phẩm của một SKU (cột `quotation_line_items_rnd` + bảng in P1–P7). */
function RndTechnicalFields({
  row,
  disabled,
  onPatch,
  sales,
  line,
  loading = false,
}: {
  row: RndLinePayload;
  disabled: boolean;
  onPatch: (patch: Partial<RndLinePayload>) => void;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
  /** Dòng đang tải: shimmer thay ô nhập (như form QA), mục con vẫn mở/đóng được. */
  loading?: boolean;
}) {
  const [fluteOpen, setFluteOpen] = useState(false);
  const [finishedOpen, setFinishedOpen] = useState(false);
  const [platesOpen, setPlatesOpen] = useState(false);
  /** Số bảng in R&D chỉnh tay bằng +/−; `null` = theo Số màu mực của Sales (và P có dữ liệu). Không lưu DB. */
  const [plateCountOverride, setPlateCountOverride] = useState<number | null>(null);
  const salesColorCount = sales?.printColorCount ?? line?.printColorCount ?? null;
  const plateCount = plateCountOverride ?? rndInitialPlateCount(row.printPlates, salesColorCount);
  const shownPlates = row.printPlates.filter((plate) => plate.plateNo <= plateCount);
  const addPlate = () => setPlateCountOverride(Math.min(plateCount + 1, RND_PLATE_COUNT));
  /** Bảng in cuối (đã có dữ liệu) đang chờ xác nhận xóa. */
  const [confirmPlateRemove, setConfirmPlateRemove] = useState(false);
  const removePlate = () => {
    setConfirmPlateRemove(false);
    setPlateCountOverride(plateCount - 1);
    onPatch({ printPlates: rndClearPlate(row.printPlates, plateCount) });
  };
  const requestRemovePlate = () => {
    if (plateCount <= 0) return;
    const plate = row.printPlates.find((item) => item.plateNo === plateCount);
    if (plate && rndPlateHasData(plate)) setConfirmPlateRemove(true);
    else removePlate();
  };
  const fluteShown = fluteOpen;
  const platesShown = platesOpen;
  const finishedShown = finishedOpen;
  const n = row.lineNumber;
  const tid = (key: string) => `rnd-field-${key}-${n}`;
  const onPlate = (plateNo: number, field: RndPlateField, value: string) =>
    onPatch({
      printPlates: row.printPlates.map((plate) => (plate.plateNo === plateNo ? { ...plate, [field]: value } : plate)),
    });
  const plateTid = (plateNo: number, field: RndPlateField) => `rnd-plate-${n}-${plateNo}-${field}`;
  return (
    <div className="form-stack">
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          data-testid={`rnd-flute-toggle-${n}`}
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
                viewOnly={disabled} loading={loading}
                icon={qaIcons.flute}
                value={row.fluteKind}
                testId={tid("fluteKind")}
                sales={sales}
                line={line}
                onChange={(v) => onPatch({ fluteKind: v })}
              />
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Cán lằn" icon={qaIcons.crease} value={row.creasing} testId={tid("creasing")} onChange={(v) => onPatch({ creasing: v })} />
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Kích thước tấm" icon={qaIcons.sheet} value={row.sheetSize} testId={tid("sheetSize")} onChange={(v) => onPatch({ sheetSize: v })} />
            </div>
            <EditableOrViewField
              viewOnly={disabled} loading={loading}
              label="Khác"
              icon={qaIcons.note}
              as="textarea"
              rows={2}
              value={row.fluteOther}
              testId={tid("fluteOther")}
              onChange={(v) => onPatch({ fluteOther: v })}
            />
          </div>
        ) : null}
      </div>
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          data-testid={`rnd-plates-toggle-${n}`}
          onClick={() => setPlatesOpen((value) => !value)}
          aria-expanded={platesShown}
        >
          In ấn
          <LineCollapseToggle open={platesShown} />
        </button>
        {platesShown ? (
          <div className="form-stack">
            {!disabled && !loading ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-[var(--color-text-muted)]" data-testid={`rnd-plate-count-${n}`}>
                  {plateCount === 0 ? "Không có bảng in" : `Bảng in P1–P${plateCount}`}
                </span>
                <button
                  type="button"
                  aria-label="Bớt một bảng in"
                  data-testid={`rnd-plate-remove-${n}`}
                  className="h-8 w-8 rounded border border-[#d1d5db] text-base leading-none disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={plateCount <= 0}
                  onClick={requestRemovePlate}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Thêm một bảng in"
                  data-testid={`rnd-plate-add-${n}`}
                  className="h-8 w-8 rounded border border-[#d1d5db] text-base leading-none disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={plateCount >= RND_PLATE_COUNT}
                  onClick={addPlate}
                >
                  +
                </button>
              </div>
            ) : null}
            {shownPlates.length > 0 ? (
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
                  {shownPlates.map((plate) => {
                    if (loading) {
                      return (
                        <tr key={plate.plateNo} data-testid={`rnd-plate-${n}-${plate.plateNo}`} aria-busy>
                          <td className="border border-[var(--color-border)] px-2 py-2 font-medium">P{plate.plateNo}</td>
                          {[0, 1, 2, 3, 4].map((cell) => (
                            <td key={cell} className="border border-[var(--color-border)] p-2">
                              <SkeletonBar preset="barWide" className="h-4 w-full max-w-none" />
                            </td>
                          ))}
                        </tr>
                      );
                    }
                    const trameValue = plate.trame;
                    const trameChoices =
                      RND_TRAME_VALUES.includes(trameValue) || trameValue === "" ? RND_TRAME_VALUES : [trameValue, ...RND_TRAME_VALUES];
                    return (
                      <tr key={plate.plateNo} data-testid={`rnd-plate-${n}-${plate.plateNo}`}>
                        <td className="border border-[var(--color-border)] px-2 py-2 font-medium">P{plate.plateNo}</td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm" data-testid={plateTid(plate.plateNo, "colorSystem")}>
                              {plate.colorSystem.trim() || "—"}
                            </span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              data-testid={plateTid(plate.plateNo, "colorSystem")}
                              value={plate.colorSystem}
                              onChange={(e) => onPlate(plate.plateNo, "colorSystem", e.target.value)}
                            />
                          )}
                        </td>
                        <td className="border border-[var(--color-border)] p-1 align-top">
                          <FormulaTextarea
                            testId={plateTid(plate.plateNo, "formulaComposition")}
                            value={plate.formulaComposition}
                            disabled={disabled}
                            onChange={(value) => onPlate(plate.plateNo, "formulaComposition", value)}
                          />
                        </td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm" data-testid={plateTid(plate.plateNo, "quota")}>
                              {plate.quota.trim() || "—"}
                            </span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              data-testid={plateTid(plate.plateNo, "quota")}
                              value={plate.quota}
                              onChange={(e) => onPlate(plate.plateNo, "quota", e.target.value)}
                            />
                          )}
                        </td>
                        <td className="border border-[var(--color-border)] p-1">
                          {disabled ? (
                            <span className="block px-2 py-1 text-sm" data-testid={plateTid(plate.plateNo, "trame")}>
                              {trameValue.trim() || "—"}
                            </span>
                          ) : (
                          <select
                            className="h-9 w-full rounded border border-[#d1d5db] px-1 text-sm"
                            data-testid={plateTid(plate.plateNo, "trame")}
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
                            <span className="block px-2 py-1 text-sm" data-testid={plateTid(plate.plateNo, "anilox")}>
                              {plate.anilox.trim() || "—"}
                            </span>
                          ) : (
                            <input
                              className="h-9 w-full rounded border border-[#d1d5db] px-2 text-sm"
                              inputMode="numeric"
                              maxLength={4}
                              data-testid={plateTid(plate.plateNo, "anilox")}
                              value={plate.anilox}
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
            ) : null}
            <EditableOrViewField
              viewOnly={disabled} loading={loading}
              label="Khác"
              icon={qaIcons.note}
              as="textarea"
              rows={2}
              value={row.printOtherNotes}
              testId={tid("printOtherNotes")}
              onChange={(v) => onPatch({ printOtherNotes: v })}
            />
          </div>
        ) : null}
        {!disabled && confirmPlateRemove ? (
          <ConfirmRemoveDialog
            title="Xác nhận xóa bảng in"
            message={`Dữ liệu đã nhập của bảng in P${plateCount} sẽ bị xóa. Thao tác này không thể hoàn tác.`}
            onCancel={() => setConfirmPlateRemove(false)}
            onConfirm={removePlate}
          />
        ) : null}
      </div>
      <div>
        <button
          type="button"
          className={qaRndNestedSectionToggleClass}
          data-testid={`rnd-finish-toggle-${n}`}
          onClick={() => setFinishedOpen((value) => !value)}
          aria-expanded={finishedShown}
        >
          Thành phẩm
          <LineCollapseToggle open={finishedShown} />
        </button>
        {finishedShown ? (
          <div className="form-stack">
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Dán" icon={qaIcons.glue} value={row.finishGlue} testId={tid("finishGlue")} onChange={(v) => onPatch({ finishGlue: v })} />
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Ghim" icon={qaIcons.staple} value={row.finishStaple} testId={tid("finishStaple")} onChange={(v) => onPatch({ finishStaple: v })} />
            </div>
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Bế" icon={qaIcons.box} value={row.finishDieCut} testId={tid("finishDieCut")} onChange={(v) => onPatch({ finishDieCut: v })} />
              <EditableOrViewField viewOnly={disabled} loading={loading} label="Cán màng" icon={qaIcons.film} value={row.filmLamination} testId={tid("filmLamination")} onChange={(v) => onPatch({ filmLamination: v })} />
            </div>
            <div className="form-grid form-grid--2 form-grid--tight items-center">
              <EditableOrViewField
                viewOnly={disabled} loading={loading}
                label="Cách bó cột"
                icon={qaIcons.bundle}
                as="textarea"
                rows={2}
                value={row.bundlingMethod}
                testId={tid("bundlingMethod")}
                onChange={(v) => onPatch({ bundlingMethod: v })}
              />
              <EditableOrViewField
                viewOnly={disabled} loading={loading}
                label="Đóng pallet"
                icon={qaIcons.pallet}
                as="textarea"
                rows={2}
                value={row.palletNotes}
                testId={tid("palletNotes")}
                onChange={(v) => onPatch({ palletNotes: v })}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Khung tệp R&D khi dòng đang tải (như form QA): nhãn giữ nguyên, danh sách là shimmer, chưa tải lên được. */
function RndAttachmentBlockLoading({ lineNumber }: { lineNumber: number }) {
  return (
    <div data-testid={`rnd-attachments-${lineNumber}`} aria-busy>
      <p className={`mb-2 ${qaRndFakeLinkLabelClass}`}>Tệp đính kèm R&D</p>
      <div className="flex w-full min-w-0 flex-col gap-2">
        <AttachmentItemCardSkeleton />
        <AttachmentItemCardSkeleton />
      </div>
    </div>
  );
}

function RndAttachmentBlock({ lineNumber, loading = false }: { lineNumber: number; loading?: boolean }) {
  if (loading) return <RndAttachmentBlockLoading lineNumber={lineNumber} />;
  return <RndAttachmentBlockLoaded lineNumber={lineNumber} />;
}

/**
 * Tệp R&D của một dòng, như tệp Sales: danh sách nằm trong GET `…/line-items/{n}/rnd` (`attachments`), form đã tải
 * nên lấy từ cache; tải lên / xóa xong thì đọc lại GET đó.
 */
function RndAttachmentBlockLoaded({ lineNumber }: { lineNumber: number }) {
  const { code } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const cached = peekQuotationLineRnd(code, lineNumber)?.attachments;
  return (
    <LineAttachmentsBlock
      lineNumber={lineNumber}
      section="rnd"
      label="Tệp đính kèm R&D"
      testIdPrefix="rnd"
      initialFiles={cached}
      // Chỉ R&D, và chỉ khi báo giá ở `qa_rnd_review` (backend trả 403 / 409 ngoài phạm vi này).
      canUpload={canEditQaRndForm(detail, user, "R&D")}
      load={() => reloadQuotationLineRndAttachments(code, lineNumber)}
    />
  );
}

/**
 * Khung tệp một SKU theo phân vùng (R&D, EXECUTOR): tải lên / xóa xong thì đọc lại danh sách qua `load`.
 * `initialFiles` không có → đọc ngay khi mở. Test id: `{prefix}-attachments-{n}`, `{prefix}-file-{n}`, `{prefix}-file-delete-{n}`.
 */
/**
 * Khung tệp của một SKU khi dữ liệu dòng đang tải: shimmer đúng kích thước khung upload (đo bằng chính
 * `AttachmentUploadWizard` ẩn đi) và một hàng tệp, để mở dòng không bị giật khi dữ liệu về.
 */
function LineAttachmentsBlockLoading({
  lineNumber,
  testIdPrefix,
  canUpload,
}: {
  lineNumber: number;
  testIdPrefix: string;
  canUpload: boolean;
}) {
  return (
    <div aria-busy aria-label="Đang tải tệp đính kèm" data-testid={`${testIdPrefix}-attachments-loading-${lineNumber}`}>
      {canUpload ? (
        <div className="relative">
          <div className="invisible" aria-hidden>
            <AttachmentUploadWizard currentCount={0} onFilesAccepted={() => {}} />
          </div>
          <SkeletonBar preset="barWide" className="absolute inset-0 h-full w-full max-w-none rounded-[var(--radius-md)]" />
        </div>
      ) : null}
      <div className={canUpload ? "mt-4" : ""}>
        <AttachmentItemCardSkeleton />
      </div>
    </div>
  );
}

function LineAttachmentsBlock({
  lineNumber,
  section,
  label,
  testIdPrefix,
  initialFiles,
  canUpload,
  load,
}: {
  lineNumber: number;
  section: "rnd" | "executor_consolidation";
  /** Bỏ trống → không hiện dòng tiêu đề «nhãn (n/max)» (QUO-08). */
  label?: string;
  testIdPrefix: string;
  initialFiles: QuotationAttachment[] | undefined;
  canUpload: boolean;
  load: () => Promise<QuotationAttachment[]>;
}) {
  const { code } = useQuotationContext();
  const [files, setFiles] = useState<QuotationAttachment[]>(() => initialFiles ?? []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = () =>
    load()
      .then(setFiles)
      .catch((loadError: unknown) => setError(quotationsErrorMessage(loadError)));

  const hasInitial = initialFiles !== undefined;
  useEffect(() => {
    if (!hasInitial) void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, lineNumber]);

  const uploadFiles = async (incoming: File[]) => {
    if (!canUpload || incoming.length === 0) return;
    setUploading(true);
    setError(null);
    // Một tệp lỗi không chặn các tệp còn lại.
    const failed: { name: string; reason: string }[] = [];
    for (const file of incoming) {
      try {
        await uploadAttachmentFile(code, file, section, lineNumber);
      } catch (uploadError: unknown) {
        failed.push({ name: file.name, reason: quotationsErrorMessage(uploadError) });
      }
    }
    // Đọc lại cả khi có lỗi (tệp đã lên vẫn phải hiện); báo lỗi tải lên đặt sau để `reload` không ghi đè.
    await reload();
    if (failed.length > 0) {
      const reasons = [...new Set(failed.map((f) => f.reason))].join(" ");
      setError(`Chưa tải lên được: ${failed.map((f) => f.name).join(", ")}. ${reasons}`);
    }
    setUploading(false);
  };

  const onDelete = async (attachmentId: string) => {
    if (!canUpload) return;
    setError(null);
    try {
      await deleteAttachment(code, attachmentId);
      await reload();
    } catch (deleteError: unknown) {
      setError(quotationsErrorMessage(deleteError));
    }
  };

  const onDownload = async (file: QuotationAttachment) => {
    setError(null);
    try {
      await downloadStoredAttachment(file.storageKey, file.fileName);
    } catch (downloadError: unknown) {
      setError(downloadError instanceof Error ? downloadError.message : String(downloadError));
    }
  };

  const maxFiles = quotationAttachmentMaxFiles(section);
  const full = files.length >= maxFiles;

  return (
    <div data-testid={`${testIdPrefix}-attachments-${lineNumber}`}>
      {label ? (
        <p className={`mb-2 ${qaRndFakeLinkLabelClass}`}>
          {label} ({files.length}/{maxFiles})
        </p>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div>
        <AttachmentUploadWizard
          currentCount={files.length}
          maxFiles={maxFiles}
          disabled={!canUpload || uploading}
          uploading={uploading}
          onFilesAccepted={(picked) => void uploadFiles(picked)}
        />
      </div>
      {full ? (
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">
          Đã đủ {maxFiles} files. Xóa bớt để tải thêm.
        </p>
      ) : null}
      {!canUpload && files.length === 0 && !error ? (
        // Chỉ xem, chưa có tệp: không có wizard, không có thẻ → nói rõ thay vì để trống.
        <p
          className="text-sm text-[var(--color-text-muted)]"
          data-testid={`${testIdPrefix}-attachments-empty-${lineNumber}`}
        >
          Chưa có tệp đính kèm.
        </p>
      ) : null}
      {files.length > 0 ? (
        // Cùng thẻ tệp với form Sales (`AttachmentItemCard`): sửa được → dung lượng + Tải xuống / Xóa;
        // chỉ xem → dung lượng + thời gian tải lên + Tải xuống.
        <ul className="mt-4 flex w-full min-w-0 flex-col gap-2">
          {files.map((file) => (
            <li key={file.id} data-testid={`${testIdPrefix}-file-${lineNumber}`}>
              <AttachmentItemCard
                fileName={file.fileName}
                fileSizeBytes={file.fileSizeBytes}
                uploadedAt={canUpload ? undefined : file.uploadedAt}
                mimeType={file.mimeType}
                fileExtension={file.fileExtension}
                state={canUpload ? "default" : "read-only"}
                onDownload={() => void onDownload(file)}
                onDelete={canUpload ? () => void onDelete(file.id) : undefined}
                downloadTestId={`${testIdPrefix}-file-download-${lineNumber}`}
                deleteTestId={`${testIdPrefix}-file-delete-${lineNumber}`}
              />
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
  sales,
  line,
  load,
  onRetry,
}: {
  row: RndLinePayload;
  disabled: boolean;
  onPatch: (patch: Partial<RndLinePayload>) => void;
  sales?: QuotationLineItemSales | null;
  line?: import("../../api/quotations").LineItem | null;
  /** Trạng thái GET R&D của dòng: chưa `loaded` thì không có ô nhập (dữ liệu về sau không ghi đè chữ vừa gõ). */
  load: QaLineLoad;
  onRetry: () => void;
}) {
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const analysisShown = analysisOpen;
  const n = row.lineNumber;
  const tid = (key: string) => `rnd-field-${key}-${n}`;
  const loading = load.state === "loading";

  if (load.state === "error") {
    return (
      <div className="form-stack" data-testid={`rnd-line-body-${n}`}>
        <Notice tone="error" testId={`rnd-line-error-${n}`}>
          {`Không tải được dữ liệu R&D dòng ${n}: ${load.message}`}
        </Notice>
        <div>
          <Button variant="secondary" onClick={onRetry} testId={`rnd-line-retry-${n}`}>
            Thử lại
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="form-stack" data-testid={`rnd-line-body-${n}`} aria-busy={loading || undefined}>
      <div>
        <button
          type="button"
          className={qaRndAnalysisToggleClass}
          data-testid={`rnd-analysis-toggle-${n}`}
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
            viewOnly={disabled} loading={loading}
            label="Bảng in"
            icon={qaIcons.plate}
            alignWithControl
            value={row.layoutCode}
            testId={tid("layoutCode")}
            onChange={(v) => onPatch({ layoutCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-2 md:row-start-2">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Khuôn bế"
            icon={qaIcons.die}
            alignWithControl
            value={row.dieCode}
            testId={tid("dieCode")}
            onChange={(v) => onPatch({ dieCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-1 md:row-start-3">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Mã báo giá bảng in"
            icon={qaIcons.note}
            alignWithControl
            value={row.layoutQuoteCode}
            testId={tid("layoutQuoteCode")}
            onChange={(v) => onPatch({ layoutQuoteCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-2 md:row-start-3">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Mã báo giá khuôn bế"
            icon={qaIcons.note}
            alignWithControl
            value={row.dieQuoteCode}
            testId={tid("dieQuoteCode")}
            onChange={(v) => onPatch({ dieQuoteCode: v })}
          />
        </div>
        <div className="flex items-center md:col-start-1 md:row-start-4">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Chi phí bản in"
            required
            requiredInside
            icon={fieldIcons.money}
            alignWithControl
            value={row.printingPlateCost}
            testId={tid("printingPlateCost")}
            onChange={(v) => onPatch({ printingPlateCost: v })}
          />
        </div>
        <div className="flex items-center md:col-start-2 md:row-start-4">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Chi phí khuôn bế"
            required
            requiredInside
            icon={fieldIcons.money}
            alignWithControl
            value={row.dieCost}
            testId={tid("dieCost")}
            onChange={(v) => onPatch({ dieCost: v })}
          />
        </div>
        <div className="flex min-h-0 flex-col self-stretch md:col-start-3 md:row-start-2 md:row-span-2">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Phương án sản xuất"
            required
            requiredInside
            stretch
            icon={qaIcons.plan}
            as="textarea"
            rows={2}
            value={row.productionPlan}
            testId={tid("productionPlan")}
            onChange={(v) => onPatch({ productionPlan: v })}
          />
        </div>
        <div className="flex min-h-0 flex-col self-stretch md:col-start-4 md:row-start-2 md:row-span-2">
          <EditableOrViewField
            viewOnly={disabled} loading={loading}
            label="Ghi chú kỹ thuật"
            stretch
            icon={qaIcons.note}
            as="textarea"
            rows={2}
            value={row.rndNote}
            testId={tid("rndNote")}
            onChange={(v) => onPatch({ rndNote: v })}
          />
        </div>
      </div>
      <PalletDiagramBlock
        lineNumber={n}
        cartonsPerLayer={row.palletCartonsPerLayer}
        palletLayers={row.palletLayers}
        palletWrapRounds={row.palletWrapRounds}
        disabled={disabled}
        loading={loading}
        onPatch={onPatch}
      />
      <RndTechnicalFields
        row={row}
        disabled={disabled}
        onPatch={onPatch}
        sales={sales}
        line={line}
        loading={loading}
      />
      {line ? <RndAttachmentBlock lineNumber={line.lineNumber} loading={loading} /> : null}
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
  useFreshLineCaches(code);
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const navigate = useNavigate();
  const lines = useMemo(() => resolvedLineItems(detail), [detail]);
  // Màn xem (không sửa được QA): hiện trung thực dữ liệu QA đã nhập, ô trống = «—», không prefill Sales.
  const qaPrefill = qaLineFormEditable(detail, canEditQaRndForm(detail, user, "QA"));
  const [qaLineRows, setQaLineRows] = useState<QaLinePayload[]>(() =>
    buildQaFormLineState(detail, (n) => peekQuotationLineQa(code, n), qaPrefill),
  );
  // Chữ ký dữ liệu QA đã lưu theo dòng (chỉ dòng đã biết dữ liệu server). Dirty = form khác bản đã lưu.
  const [qaSavedSignatures, setQaSavedSignatures] = useState<Record<number, string>>(() =>
    buildQaSavedSignatures(detail, (n) => peekQuotationLineQa(code, n)),
  );
  const [rndLineRows, setRndLineRows] = useState<RndLinePayload[]>(() =>
    buildRndLineState(detail, (n) => peekQuotationLineRnd(code, n)),
  );
  // Chữ ký dữ liệu R&D đã lưu theo dòng (chỉ dòng đã biết dữ liệu server). Dirty = form khác bản đã lưu.
  const [rndSavedSignatures, setRndSavedSignatures] = useState<Record<number, string>>(() =>
    buildRndSavedSignatures(detail, (n) => peekQuotationLineRnd(code, n)),
  );
  // Một bảng SKU chung: mở một dòng hiện cả Form QA và Form R&D; dữ liệu mỗi dòng vẫn tải lười khi mở.
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [salesByLine, setSalesByLine] = useState<Record<number, QuotationLineItemSales>>({});
  const prevQuotationCodeRef = useRef<string | null>(null);
  // Promise tải dòng QA theo số dòng (của mã báo giá hiện tại): mở dòng và bấm Lưu dùng chung, không tải hai lần.
  const qaLineLoadsRef = useRef<Map<number, Promise<{ row: QaLinePayload; saved: string }>>>(new Map());
  const [qaLineLoad, setQaLineLoad] = useState<Record<number, QaLineLoad>>({});
  // Như QA: promise tải R&D theo dòng (mở dòng, in và bấm Lưu/Hoàn thành dùng chung) + trạng thái tải.
  const rndLineLoadsRef = useRef<Map<number, Promise<RndLineDataRow>>>(new Map());
  const [rndLineLoad, setRndLineLoad] = useState<Record<number, QaLineLoad>>({});
  // Dòng QA người dùng đã tự sửa: dirty chỉ do prefill thì rời trang không mất gì.
  const [editedQaLines, setEditedQaLines] = useState<Set<number>>(() => new Set());

  // Đổi mã báo giá → reset state theo mã ngay trong render; effect chỉ đặt lại ref (cache: useFreshLineCaches).
  const [stateForCode, setStateForCode] = useState(code);
  if (stateForCode !== code) {
    setStateForCode(code);
    setExpanded(new Set());
    setSalesByLine({});
    setQaSavedSignatures({});
    setQaLineLoad({});
    setRndLineLoad({});
    setRndSavedSignatures({});
    setEditedQaLines(new Set());
  }

  useEffect(() => {
    prevQuotationCodeRef.current = code;
    qaLineLoadsRef.current = new Map();
    rndLineLoadsRef.current = new Map();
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
        row: qaPrefill ? composeQaLinePayload(lineForQa, api) : qaSavedLinePayload(lineForQa, api),
        saved: qaLineSignature(qaSavedLinePayload(lineForQa, api)),
      };
    },
    [code, detail, qaPrefill],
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

  /**
   * Tải R&D một dòng một lần (`GET …/line-items/{n}/rnd`). Dữ liệu chỉ ghi vào form khi tải xong lần đầu; trong lúc
   * tải form R&D là shimmer, không có ô nhập. Dòng đã biết bản đã lưu (cache sau Lưu) thì không GET lại.
   * Lỗi → dòng ở trạng thái lỗi, thử lại được.
   */
  const ensureRndLineLoaded = useCallback(
    (lineNumber: number): Promise<RndLineDataRow> => {
      const existing = rndLineLoadsRef.current.get(lineNumber);
      if (existing) return existing;
      const cached = peekQuotationLineRnd(code, lineNumber);
      if (cached) {
        const done = Promise.resolve(cached);
        rndLineLoadsRef.current.set(lineNumber, done);
        return done;
      }
      const loadCode = code;
      const stillSameQuotation = () => prevQuotationCodeRef.current === loadCode;
      setRndLineLoad((prev) => ({ ...prev, [lineNumber]: { state: "loading" } }));
      const promise = fetchQuotationLineRndCached(code, lineNumber).then(
        (api) => {
          if (stillSameQuotation()) {
            const saved = rndSavedLinePayload(lineNumber, api);
            setRndLineRows((prev) =>
              prev.some((r) => r.lineNumber === lineNumber) ? patchRndLine(prev, lineNumber, saved) : prev,
            );
            setRndSavedSignatures((prev) => ({ ...prev, [lineNumber]: rndLineSignature(saved) }));
            setRndLineLoad((prev) => ({ ...prev, [lineNumber]: { state: "loaded" } }));
          }
          return api;
        },
        (loadError: unknown) => {
          if (stillSameQuotation()) {
            rndLineLoadsRef.current.delete(lineNumber);
            setRndLineLoad((prev) => ({
              ...prev,
              [lineNumber]: { state: "error", message: quotationsErrorMessage(loadError) },
            }));
          }
          throw loadError;
        },
      );
      rndLineLoadsRef.current.set(lineNumber, promise);
      return promise;
    },
    [code],
  );

  const loadPerLineRnd = useCallback(
    (lineNumber: number) => {
      if (!shouldAttemptPerLineRndFetch()) return;
      // Lỗi đã hiện trong dòng (trạng thái `error`).
      ensureRndLineLoaded(lineNumber).catch(() => undefined);
    },
    [ensureRndLineLoaded],
  );

  // Mở dòng ở khối QA: tải Sales (nếu chưa có) và QA. Lỗi đã hiện trong dòng (trạng thái `error`).
  const hydrateQaLine = useCallback(
    (lineNumber: number) => {
      ensureQaLineLoaded(lineNumber).catch(() => undefined);
      void loadSalesForLine(lineNumber);
    },
    [ensureQaLineLoaded, loadSalesForLine],
  );

  // Mở dòng ở khối R&D: tải Sales (nếu chưa có) và R&D.
  const hydrateRndLine = useCallback(
    (lineNumber: number) => {
      void loadSalesForLine(lineNumber);
      loadPerLineRnd(lineNumber);
    },
    [loadPerLineRnd, loadSalesForLine],
  );

  const toggleLine = useCallback(
    (lineNumber: number) => {
      const opening = !expanded.has(lineNumber);
      setExpanded((prev) => {
        const next = new Set(prev);
        if (opening) next.add(lineNumber);
        else next.delete(lineNumber);
        return next;
      });
      // Tải ngoài updater của setState: updater phải thuần (StrictMode gọi hai lần).
      if (opening) {
        hydrateQaLine(lineNumber);
        hydrateRndLine(lineNumber);
      }
    },
    [expanded, hydrateQaLine, hydrateRndLine],
  );

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEditQa = canEditQaRndForm(detail, user, "QA");
  const canEditRnd = canEditQaRndForm(detail, user, "R&D");
  const qaFormEditable = qaLineFormEditable(detail, canEditQa);
  const rndFormEditable = rndLineFormEditable(detail, canEditRnd);

  // Detail mới → dựng lại dòng QA/R&D ngay trong render.
  const [lineRowsForDetail, setLineRowsForDetail] = useState(detail);
  if (lineRowsForDetail !== detail) {
    setLineRowsForDetail(detail);
    setQaLineRows(buildQaFormLineState(detail, (n) => peekQuotationLineQa(code, n), qaPrefill));
    setQaSavedSignatures(buildQaSavedSignatures(detail, (n) => peekQuotationLineQa(code, n)));
    setRndLineRows(buildRndLineState(detail, (n) => peekQuotationLineRnd(code, n)));
    setRndSavedSignatures(buildRndSavedSignatures(detail, (n) => peekQuotationLineRnd(code, n)));
  }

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
    setExpanded(prune);
  }

  // Dòng QA khác bản đã lưu (kể cả do prefill). Sửa về đúng giá trị cũ → hết dirty.
  const dirtyQaLines = qaLineRows
    .filter((row) => {
      const saved = qaSavedSignatures[row.lineNumber];
      return saved !== undefined && qaLineSignature(row) !== saved;
    })
    .map((row) => row.lineNumber);
  // Dòng R&D khác bản đã lưu (chỉ dòng đã biết bản đã lưu).
  const dirtyRndLines = rndLineRows
    .filter((row) => {
      const saved = rndSavedSignatures[row.lineNumber];
      return saved !== undefined && rndLineSignature(row) !== saved;
    })
    .map((row) => row.lineNumber);
  // Lưu bật khi có dòng khác bản đã lưu. Luật QA / R&D kiểm lúc bấm Lưu trên MỌI dòng (`prepareQaSave` / `prepareRndSave`).
  const canPersistQa = canEditQa && dirtyQaLines.length > 0;
  const canPersistRnd = canEditRnd && rndFormEditable && dirtyRndLines.length > 0;
  useUnsavedChangesGuard((canPersistQa && dirtyQaLines.some((n) => editedQaLines.has(n))) || canPersistRnd);
  // Một task chung QA + R&D: chỉ R&D hoàn thành, khi báo giá ở qa_rnd_review (trong canEditRnd).
  // Backend kiểm QA hợp lệ mọi dòng, R&D đủ luật mọi dòng và mỗi SKU có ít nhất 1 tệp R&D.
  const canCompleteRnd = canEditRnd && rndFormEditable;
  // testid SIT: form R&D khi người dùng chỉ sửa R&D, còn lại giữ testid QA.
  const rndOnly = canEditRnd && !canEditQa;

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

  /**
   * Trước khi lưu / hoàn thành R&D: tải dòng chưa mở (GET theo dòng), rồi kiểm luật R&D trên MỌI dòng.
   * Trả về dòng + danh sách dòng dirty để PUT, hoặc `errors` (không PUT).
   */
  const prepareRndSave = async (): Promise<
    { rows: RndLinePayload[]; dirty: number[]; errors?: undefined } | { errors: string[] }
  > => {
    let rows = rndLineRows;
    const savedSigs = { ...rndSavedSignatures };
    const missing = rows.filter((row) => savedSigs[row.lineNumber] === undefined).map((row) => row.lineNumber);
    for (let index = 0; index < missing.length; index += 4) {
      const batch = missing.slice(index, index + 4);
      const loaded = await Promise.all(
        batch.map(async (lineNumber) => {
          try {
            return { ok: true as const, lineNumber, api: await ensureRndLineLoaded(lineNumber) };
          } catch (loadError: unknown) {
            return {
              ok: false as const,
              lineNumber,
              loadError: `Không tải được dữ liệu R&D dòng ${lineNumber}: ${quotationsErrorMessage(loadError)}`,
            };
          }
        }),
      );
      const loadErrors: string[] = [];
      for (const item of loaded) {
        if (!item.ok) {
          loadErrors.push(item.loadError);
          continue;
        }
        const saved = rndSavedLinePayload(item.lineNumber, item.api);
        rows = patchRndLine(rows, item.lineNumber, saved);
        savedSigs[item.lineNumber] = rndLineSignature(saved);
      }
      if (loadErrors.length > 0) return { errors: loadErrors };
    }
    if (missing.length > 0) {
      setRndLineRows(rows);
      setRndSavedSignatures(savedSigs);
    }
    const errors = validateRndLines(rows);
    if (errors.length > 0) return { errors };
    const dirty = rows
      .filter((row) => savedSigs[row.lineNumber] !== undefined && rndLineSignature(row) !== savedSigs[row.lineNumber])
      .map((row) => row.lineNumber);
    return { rows, dirty };
  };

  /** Một lần PUT cho mọi dòng: dòng dirty gửi đủ field, dòng khác `includesQaDetail: false` (server giữ nguyên). */
  const persistQa = async (qa: { rows: QaLinePayload[]; dirty: number[] }): Promise<boolean> => {
    if (qa.dirty.length === 0) return false;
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
    return true;
  };

  /** Một lần `PUT /quotations/{code}/rnd`: dòng dirty gửi đủ field, dòng khác `includesRndDetail: false`. */
  const persistRnd = async (rnd: { rows: RndLinePayload[]; dirty: number[] }): Promise<boolean> => {
    if (rnd.dirty.length === 0) return false;
    const saved = await saveQuotationRnd(code, rndSaveBody(rnd.rows, rnd.dirty));
    for (const row of saved.lineItems) primeQuotationLineRndCache(code, row.lineNumber, row);
    const savedRows = saved.lineItems.map((row) => rndSavedLinePayload(row.lineNumber, row));
    setRndLineRows((prev) => savedRows.reduce((acc, row) => patchRndLine(acc, row.lineNumber, row), prev));
    setRndSavedSignatures((prev) => {
      const out = { ...prev };
      for (const row of savedRows) out[row.lineNumber] = rndLineSignature(row);
      return out;
    });
    return true;
  };

  const save = async () => {
    if (!canPersistQa && !canPersistRnd) return;
    setPending(true);
    setError(null);
    try {
      const preparedQa = canPersistQa ? await prepareQaSave() : undefined;
      const preparedRnd = canPersistRnd ? await prepareRndSave() : undefined;
      const errors = [...(preparedQa?.errors ?? []), ...(preparedRnd?.errors ?? [])];
      if (errors.length > 0) {
        setError(errors.join("\n"));
        return;
      }
      let changed = false;
      if (preparedQa && !preparedQa.errors) changed = (await persistQa(preparedQa)) || changed;
      if (preparedRnd && !preparedRnd.errors) changed = (await persistRnd(preparedRnd)) || changed;
      // Detail mới → form dựng lại từ cache vừa ghi, hết dirty (không GET lại từng dòng).
      if (changed) applyDetail(await getQuotation(code));
      // Lưu xong về menu công việc.
      navigate("/tasks");
    } catch (saveError: unknown) {
      setError(quotationsErrorMessage(saveError));
    } finally {
      setPending(false);
    }
  };

  /** R&D hoàn thành task chung: kiểm + lưu R&D (và QA nếu người dùng sửa được, có thay đổi), rồi `complete`; backend kiểm lại QA, R&D, tệp. */
  const complete = async () => {
    if (!canCompleteRnd) return;
    setPending(true);
    setError(null);
    try {
      const preparedQa = canPersistQa ? await prepareQaSave() : undefined;
      const preparedRnd = await prepareRndSave();
      const errors = [...(preparedQa?.errors ?? []), ...(preparedRnd.errors ?? [])];
      if (errors.length > 0 || preparedRnd.errors) {
        setError(errors.join("\n"));
        return;
      }
      if (preparedQa && !preparedQa.errors) await persistQa(preparedQa);
      await persistRnd(preparedRnd);
      await completeQaRndTask(code);
      // Hoàn thành xong R&D không còn việc trên báo giá này: về danh sách báo giá.
      navigate("/quotations");
    } catch (completeError: unknown) {
      setError(quotationsErrorMessage(completeError));
    } finally {
      setPending(false);
    }
  };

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

      {error ? (
        <Notice tone="error" testId={rndOnly ? "rnd-error-banner" : "qa-error-banner"}>
          {error}
        </Notice>
      ) : null}

      <div className="form-stack">
        <section className="form-stack" data-testid="tech-form-block">
          <h2 className="sr-only" data-testid="tech-form-title">Form QA và Form R&D</h2>
          {lines.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)]">Chưa có dòng hàng.</p>
          ) : (
            <TechLineItemsTable
              lines={lines}
              expandHeader={
                <PrintTechFormsMenu
                  code={code}
                  forms={(["qa", "rnd"] as const).filter((form) => canPrintForm(form, detail.quotation.workflowStatus))}
                  compact
                />
              }
              expanded={expanded}
              onToggleLine={toggleLine}
              renderExpand={(line) => {
                const qaRow = qaLineRows.find((r) => r.lineNumber === line.lineNumber);
                const rndRow = rndLineRows.find((r) => r.lineNumber === line.lineNumber);
                const sales = salesByLine[line.lineNumber] ?? peekQuotationLineSales(code, line.lineNumber);
                return (
                  <div className="form-stack">
                    {qaRow ? (
                      <section className="form-stack" data-testid="qa-form-block">
                        <QaLineFieldsBody
                          row={qaRow}
                          disabled={!qaFormEditable}
                          onPatch={(patch) => {
                            setEditedQaLines((prev) => new Set(prev).add(line.lineNumber));
                            setQaLineRows((prev) => patchQaLine(prev, line.lineNumber, patch));
                          }}
                          sales={sales}
                          line={line}
                          load={qaLineLoad[line.lineNumber] ?? { state: "loading" }}
                          onRetry={() => hydrateQaLine(line.lineNumber)}
                        />
                      </section>
                    ) : null}
                    {rndRow ? (
                      <section className="form-stack" data-testid="rnd-form-block">
                        <RndLineFieldsBody
                          row={rndRow}
                          disabled={!rndFormEditable}
                          onPatch={(patch) => setRndLineRows((prev) => patchRndLine(prev, line.lineNumber, patch))}
                          sales={sales}
                          line={line}
                          load={
                            rndLineLoad[line.lineNumber] ??
                            (rndSavedSignatures[line.lineNumber] !== undefined ? { state: "loaded" } : { state: "loading" })
                          }
                          onRetry={() => loadPerLineRnd(line.lineNumber)}
                        />
                      </section>
                    ) : null}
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
        canSave={canPersistQa || canPersistRnd}
        saveTestId={rndOnly ? "rnd-save" : "qa-save"}
        // Nút Lưu luôn hiện khi được sửa, chỉ bật khi form khác bản đã lưu; luật kiểm lúc bấm Lưu.
        saveVisible={canPersistQa || canPersistRnd || (canEditQa && qaFormEditable) || (canEditRnd && rndFormEditable)}
        canComplete={canCompleteRnd}
        completeTestId="rnd-complete"
        pending={pending}
        note={
          canEditQa && !canEditRnd ? "Sau khi QA lưu, R&D sẽ bấm Hoàn thành để chuyển báo giá sang bước Tổng hợp." : undefined
        }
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

/** Tệp EXECUTOR của cả tab (một lần `GET /quotations/{code}/attachments`, lọc section `executor_consolidation`). */
type ExecutorFilesLoad =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "loaded"; attachments: QuotationAttachment[] }
  | { state: "error"; message: string };

const executorFilesOf = (all: QuotationAttachment[]) => all.filter((a) => a.section === "executor_consolidation");

const formatMoney = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("vi-VN"));

/**
 * QUO-08 — EXECUTOR tổng hợp: mỗi SKU một dòng, chi phí bản in / khuôn bế của R&D (chỉ đọc) nằm trên hàng SKU;
 * dữ liệu hiển thị lấy hết từ landing `GET /quotations/{code}`; mở dòng chỉ cần tệp EXECUTOR — lần mở đầu gọi
 * `GET /quotations/{code}/attachments` một lần cho cả tab, mở dòng khác không gọi lại.
 * Nhập đơn giá = duyệt SKU; «Từ chối» cần lý do. Lưu: không kiểm luật, chỉ bật khi form khác bản đã lưu, gửi
 * `includesExecutorDetail: true` cho SKU đã sửa. Hoàn thành: chỉ bật khi form hợp lệ (mọi SKU có giá > 0 hoặc từ chối
 * kèm lý do, VAT 0–100); lưu thay đổi rồi hoàn thành → `approved` / `rejected`.
 */
function QuoteConsolidationPageBody() {
  const { code, applyDetail } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const navigate = useNavigate();
  const items = useMemo(
    () => [...resolvedLineItems(detail)].sort((a, b) => a.lineNumber - b.lineNumber),
    [detail],
  );
  const customerName = detail.quotation.customerName ?? detail.customerSnapshot?.customerName ?? "—";
  const canEdit = canEditConsolidationForm(detail, user);
  /** QA và R&D không xem đơn giá EXECUTOR: bỏ hẳn cột Price. */
  const showPrice = canViewExecutorPrice(user?.groups);
  const task = detail.tasks.find((t) => t.taskType === "executor_consolidation");

  const [lines, setLines] = useState<ExecutorLineState[]>(() => executorLinesFromItems(items));
  const [savedLineSigs, setSavedLineSigs] = useState<Record<number, string>>(() =>
    Object.fromEntries(executorLinesFromItems(items).map((l) => [l.lineNumber, executorLineSignature(l)])),
  );
  const [header, setHeader] = useState<ExecutorHeaderState>(() => executorHeaderFromSaved(detail.executorConsolidation));
  const [savedHeaderSig, setSavedHeaderSig] = useState(() =>
    executorHeaderSignature(executorHeaderFromSaved(detail.executorConsolidation)),
  );
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [files, setFiles] = useState<ExecutorFilesLoad>({ state: "idle" });
  /** SKU vừa bấm «−»: ô «Lý do từ chối» trên hàng nhận focus (không tự focus khi mở trang). */
  const [justRejected, setJustRejected] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Detail mới (sau Lưu / Hoàn thành / đổi mã) → dựng lại form từ dữ liệu đã lưu, ngay trong render.
  const [formForDetail, setFormForDetail] = useState(detail);
  if (formForDetail !== detail) {
    setFormForDetail(detail);
    const fresh = executorLinesFromItems(items);
    setLines(fresh);
    setSavedLineSigs(Object.fromEntries(fresh.map((l) => [l.lineNumber, executorLineSignature(l)])));
    const freshHeader = executorHeaderFromSaved(detail.executorConsolidation);
    setHeader(freshHeader);
    setSavedHeaderSig(executorHeaderSignature(freshHeader));
  }
  const [stateForCode, setStateForCode] = useState(code);
  if (stateForCode !== code) {
    setStateForCode(code);
    setExpanded(new Set());
    setFiles({ state: "idle" });
  }

  const codeRef = useRef(code);
  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  /** Đọc tệp EXECUTOR của cả báo giá (một request cho mọi SKU); trả về bản mới để khung tệp của SKU dùng lại. */
  const loadFiles = useCallback((): Promise<QuotationAttachment[]> => {
    const loadCode = code;
    setFiles((prev) => (prev.state === "loaded" ? prev : { state: "loading" }));
    return listAttachments(code).then(
      (res) => {
        const attachments = executorFilesOf(res.attachments ?? []);
        if (codeRef.current === loadCode) setFiles({ state: "loaded", attachments });
        return attachments;
      },
      (loadError: unknown) => {
        if (codeRef.current === loadCode) {
          setFiles((prev) => (prev.state === "loaded" ? prev : { state: "error", message: quotationsErrorMessage(loadError) }));
        }
        throw loadError;
      },
    );
  }, [code]);

  const toggleLine = (lineNumber: number) => {
    const opening = !expanded.has(lineNumber);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (opening) next.add(lineNumber);
      else next.delete(lineNumber);
      return next;
    });
    if (opening && (files.state === "idle" || files.state === "error")) loadFiles().catch(() => undefined);
  };

  const patchLine = (lineNumber: number, update: (line: ExecutorLineState) => ExecutorLineState) =>
    setLines((prev) => prev.map((l) => (l.lineNumber === lineNumber ? update(l) : l)));

  const dirtyLines = lines.filter((l) => executorLineSignature(l) !== savedLineSigs[l.lineNumber]).map((l) => l.lineNumber);
  const headerDirty = executorHeaderSignature(header) !== savedHeaderSig;
  const dirty = dirtyLines.length > 0 || headerDirty;
  useUnsavedChangesGuard(Boolean(canEdit) && dirty);
  const completeErrors = executorCompleteErrors(header, lines);
  // Không có task trong detail thì quyền sửa đã đủ (backend kiểm task mở).
  const canComplete = Boolean(canEdit && (!task || task.taskStatus === "in_progress"));

  /** Lưu thay đổi (nếu có). Trả `true` khi đã lưu hoặc không có gì để lưu. */
  const persist = async (): Promise<boolean> => {
    if (!dirty) return true;
    const typeErrors = executorSaveTypeErrors(header, lines);
    if (typeErrors.length > 0) {
      setError(typeErrors.join("\n"));
      return false;
    }
    const saved = await saveQuotationExecutor(code, executorSaveBody(header, lines, dirtyLines));
    const savedRows = saved.lineItems.map((row) => executorLineFromSaved(row.lineNumber, row));
    setLines((prev) => prev.map((l) => savedRows.find((r) => r.lineNumber === l.lineNumber) ?? l));
    setSavedLineSigs((prev) => {
      const out = { ...prev };
      for (const row of savedRows) out[row.lineNumber] = executorLineSignature(row);
      return out;
    });
    const savedHeader = executorHeaderFromSaved(saved.consolidation);
    setHeader(savedHeader);
    setSavedHeaderSig(executorHeaderSignature(savedHeader));
    return true;
  };

  const save = async () => {
    if (!canEdit || !dirty) return;
    setPending(true);
    setError(null);
    try {
      if (await persist()) applyDetail(await getQuotation(code));
    } catch (saveError: unknown) {
      setError(quotationsErrorMessage(saveError));
    } finally {
      setPending(false);
    }
  };

  const complete = async () => {
    if (!canComplete || completeErrors.length > 0) return;
    setPending(true);
    setError(null);
    try {
      if (!(await persist())) return;
      await completeTask(code, "executor_consolidation");
      // Như R&D: Hoàn thành xong không còn việc trên báo giá này, về danh sách báo giá.
      navigate("/quotations");
    } catch (completeError: unknown) {
      setError(quotationsErrorMessage(completeError));
    } finally {
      setPending(false);
    }
  };

  /** Chi phí R&D chỉ đọc, lấy từ landing (`lineItems[].printingPlateCost`, `dieCost`). */
  const lineCost = (line: LineItem, key: "printingPlateCost" | "dieCost") => line[key];

  const allSummaryColumns: QaRndSummaryColumn[] = [
    { key: "name", header: CONSOLIDATION_COLUMN_HEADERS.name, cell: (line) => <span className="line-clamp-2">{line.itemName?.trim() || "—"}</span> },
    { key: "customer", header: CONSOLIDATION_COLUMN_HEADERS.customer, cell: () => <span className="text-[var(--color-text-muted)]">{customerName}</span> },
    { key: "flute", header: CONSOLIDATION_COLUMN_HEADERS.flute, cell: (line) => line.fluteType?.trim() || "—" },
    // Tab Tổng hợp chỉ hiện kích thước phủ bì.
    { key: "dims", header: CONSOLIDATION_COLUMN_HEADERS.dims, cell: (line) => <span data-testid={`executor-outer-dims-${line.lineNumber}`}>{formatLineOuterDimensions(line)}</span> },
    { key: "qty", header: CONSOLIDATION_COLUMN_HEADERS.qty, cell: (line) => (line.quantity != null ? line.quantity.toLocaleString("vi-VN") : "—") },
    {
      key: "plateCost",
      header: CONSOLIDATION_COLUMN_HEADERS.plateCost,
      cell: (line) => <span data-testid={`executor-plate-cost-${line.lineNumber}`}>{formatMoney(lineCost(line, "printingPlateCost"))}</span>,
    },
    {
      key: "dieCost",
      header: CONSOLIDATION_COLUMN_HEADERS.dieCost,
      cell: (line) => <span data-testid={`executor-die-cost-${line.lineNumber}`}>{formatMoney(lineCost(line, "dieCost"))}</span>,
    },
    {
      key: "price",
      // SKU từ chối: ô Price thành ô «Lý do từ chối» → tiêu đề đổi theo.
      header: <span data-testid="executor-price-header">{consolidationPriceHeader(lines.map((l) => l.rejected))}</span>,
      cell: (line) => {
        const state = lines.find((l) => l.lineNumber === line.lineNumber);
        if (state?.rejected) {
          // QUO-08: SKU từ chối — ô Price nhường chỗ cho ô «Lý do từ chối» ngay trên hàng SKU.
          if (canEdit) {
            const missing = !state.rejectionReason.trim();
            return (
              <div
                className={`flex h-8 min-w-[7rem] items-center rounded border ${
                  missing
                    ? "border-[var(--color-semantic-error)] bg-[var(--color-semantic-error-soft)] focus-within:border-[var(--color-semantic-error-hover)]"
                    : "border-[var(--color-border)] bg-white focus-within:border-[var(--color-action-primary)]"
                }`}
                title={missing ? "Nhập lý do từ chối" : undefined}
              >
                <input
                  className="min-w-0 flex-1 border-0 bg-transparent px-1.5 text-xs outline-none"
                  aria-label={`Lý do từ chối dòng ${line.lineNumber}`}
                  placeholder="Lý do từ chối"
                  data-testid={`executor-rejection-reason-${line.lineNumber}`}
                  aria-invalid={missing ? true : undefined}
                  ref={(el) => {
                    if (el && justRejected === line.lineNumber) {
                      el.focus();
                      setJustRejected(null);
                    }
                  }}
                  value={state.rejectionReason}
                  onChange={(e) => patchLine(line.lineNumber, (l) => ({ ...l, rejectionReason: e.target.value }))}
                />
              </div>
            );
          }
          return (
            <span className="flex flex-col">
              <span className="font-medium text-[var(--color-semantic-error)]" data-testid={`executor-rejected-badge-${line.lineNumber}`}>
                Đã từ chối
              </span>
              {state.rejectionReason.trim() ? (
                <span className="text-xs text-[var(--color-text-muted)]" data-testid={`executor-rejection-reason-${line.lineNumber}`}>
                  {state.rejectionReason}
                </span>
              ) : null}
            </span>
          );
        }
        const price = state ? parseMoneyText(state.unitPrice) : null;
        const shown = price != null && Number.isFinite(price) ? price.toLocaleString("vi-VN") : "";
        // QUO-08: EXECUTOR nhập đơn giá ngay trên hàng SKU (không còn ô Price trong phần mở rộng).
        if (canEdit && state) {
          // Tô đỏ ô còn thiếu / sai giá (luật Hoàn thành); chỉ là gợi ý, Lưu vẫn được khi form dirty.
          const priceError = executorPriceError(state);
          return (
            <div
              className={`flex h-8 min-w-[7rem] items-center rounded border ${
                priceError
                  ? "border-[var(--color-semantic-error)] bg-[var(--color-semantic-error-soft)] focus-within:border-[var(--color-semantic-error-hover)]"
                  : "border-[var(--color-border)] bg-white focus-within:border-[var(--color-action-primary)]"
              }`}
              title={priceError ?? undefined}
            >
              <input
                className="min-w-0 flex-1 border-0 bg-transparent px-1.5 text-right text-xs tabular-nums outline-none"
                inputMode="numeric"
                aria-label={`Price (VNĐ) dòng ${line.lineNumber}`}
                data-testid={`executor-unit-price-${line.lineNumber}`}
                aria-invalid={priceError ? true : undefined}
                value={state.unitPrice}
                onChange={(e) => patchLine(line.lineNumber, (l) => ({ ...l, unitPrice: executorPriceInput(e.target.value) }))}
              />
            </div>
          );
        }
        return <span data-testid={`executor-unit-price-${line.lineNumber}`}>{shown || "—"}</span>;
      },
    },
  ];
  const summaryColumns = showPrice ? allSummaryColumns : allSummaryColumns.filter((column) => column.key !== "price");

  return (
    <Card>
      <h2 className="mb-4 font-semibold">{showPrice ? "Tổng hợp Thông tin & Đơn giá" : "Tổng hợp Thông tin"}</h2>
      {error ? (
        <Notice tone="error" testId="executor-error-banner">
          {error}
        </Notice>
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">Chưa có dòng hàng.</p>
      ) : (
        <QaRndExpandableTableShell
          lines={items}
          expanded={expanded}
          onToggleLine={toggleLine}
          summaryColumns={summaryColumns}
          testIdPrefix="executor"
          rowActionsHeader={<span className="sr-only">{CONSOLIDATION_ACTIONS_HEADER}</span>}
          rowActionsWidth={CONSOLIDATION_ACTIONS_WIDTH}
          renderRowActions={(line) => {
            // QUO-08: Từ chối / Bỏ từ chối ngay trên hàng SKU; chỉ EXECUTOR khi được sửa.
            if (!canEdit) return null;
            const n = line.lineNumber;
            const rejected = lines.find((l) => l.lineNumber === n)?.rejected === true;
            return rejected ? (
              <CircleIconButton
                label={`Bỏ từ chối SKU ${n}`}
                variant="add"
                testId={`executor-unreject-${n}`}
                onClick={() => patchLine(n, (l) => setLineRejected(l, false))}
              />
            ) : (
              <CircleIconButton
                label={`Từ chối SKU ${n}`}
                variant="remove"
                testId={`executor-reject-${n}`}
                onClick={() => {
                  patchLine(n, (l) => setLineRejected(l, true));
                  // Ô «Lý do từ chối» hiện ngay chỗ ô Price trên hàng SKU.
                  setJustRejected(n);
                }}
              />
            );
          }}
          renderExpand={(line) => {
            const state = lines.find((l) => l.lineNumber === line.lineNumber);
            if (!state) return null;
            const n = line.lineNumber;
            return (
              <div className="form-stack" data-testid={`executor-line-form-${n}`}>
                {files.state === "error" ? (
                  <div className="flex items-center gap-3">
                    <Notice tone="error" testId={`executor-line-error-${n}`}>
                      {files.message}
                    </Notice>
                    <Button variant="text" onClick={() => void loadFiles().catch(() => undefined)}>
                      Thử lại
                    </Button>
                  </div>
                ) : null}
                {files.state === "loaded" ? (
                  <LineAttachmentsBlock
                    lineNumber={n}
                    section="executor_consolidation"
                    testIdPrefix="executor"
                    initialFiles={files.attachments.filter((a) => a.lineNumber === n)}
                    // Chỉ EXECUTOR khi `executor_consolidation` và task mở (backend trả 403 / 409 ngoài phạm vi này).
                    canUpload={canEdit}
                    // Sau tải lên / xóa: đọc lại tệp của cả báo giá (cập nhật luôn bộ nhớ của tab), lấy phần của SKU này.
                    load={() => loadFiles().then((all) => all.filter((a) => a.lineNumber === n))}
                  />
                ) : files.state === "loading" || files.state === "idle" ? (
                  <LineAttachmentsBlockLoading lineNumber={n} testIdPrefix="executor" canUpload={canEdit} />
                ) : null}
              </div>
            );
          }}
        />
      )}
      <div className="mt-4 form-grid form-grid--2">
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Thuế VAT (%)"
          showStaticLabel
          required
          iconKind="number"
          value={header.vatRate}
          onChange={(v) => setHeader((h) => ({ ...h, vatRate: v }))}
          testId="executor-vat-rate"
        />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Điều khoản thanh toán"
          showStaticLabel
          iconKind="note"
          value={header.paymentTerms}
          onChange={(v) => setHeader((h) => ({ ...h, paymentTerms: v }))}
          testId="executor-payment-terms"
        />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Điều kiện giao hàng"
          showStaticLabel
          iconKind="note"
          as="textarea"
          value={header.deliveryTerms}
          onChange={(v) => setHeader((h) => ({ ...h, deliveryTerms: v }))}
          testId="executor-delivery-terms"
        />
        <EditableOrViewField
          viewOnly={!canEdit}
          label="Ghi chú tổng hợp"
          showStaticLabel
          iconKind="note"
          as="textarea"
          value={header.consolidationNote}
          onChange={(v) => setHeader((h) => ({ ...h, consolidationNote: v }))}
          testId="executor-consolidation-note"
        />
      </div>
      <RoleActionBar
        onSave={() => void save()}
        onComplete={() => void complete()}
        canSave={Boolean(canEdit) && dirty}
        saveVisible={Boolean(canEdit)}
        canComplete={canComplete}
        completeDisabled={completeErrors.length > 0}
        pending={pending}
        saveTestId="executor-save"
        completeTestId="executor-complete"
      />
    </Card>
  );
}

/** Nhãn phân vùng tệp trên tab «File đính kèm»; chỉ các phân vùng có tệp (section `qa` cũ không hiện). */
const ATTACHMENT_SECTION_LABEL: Record<string, string> = {
  sales: "Sales",
  rnd: "R&D",
  executor_consolidation: "EXECUTOR",
};

/**
 * QUO-11 — tab «File đính kèm»: mọi tệp đang sống của báo giá (`GET /quotations/{code}/attachments`, các phân vùng
 * Sales, R&D, EXECUTOR), nhóm theo SKU. Ai mở được báo giá thì xem và tải xuống được (presign GET). Chỉ xem:
 * tải lên / xóa tệp làm ở form của từng phân vùng (Sales, R&D, EXECUTOR).
 */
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
  // Kết quả tải gắn với mã báo giá: đổi mã → coi như đang tải lại (không setState đồng bộ trong effect).
  const [loaded, setLoaded] = useState<{ code: string; attachments: QuotationAttachment[]; error: string | null } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listAttachments(code)
      .then((result) => {
        if (active) setLoaded({ code, attachments: result.attachments.filter((a) => !a.deletedAt && a.section in ATTACHMENT_SECTION_LABEL), error: null });
      })
      .catch((loadError: unknown) => {
        if (active) setLoaded({ code, attachments: [], error: quotationsErrorMessage(loadError) });
      });
    return () => {
      active = false;
    };
  }, [code]);

  const current = loaded?.code === code ? loaded : null;
  const loading = current == null;
  const attachments = useMemo(() => current?.attachments ?? [], [current]);
  const error = downloadError ?? current?.error ?? null;

  const itemNames = useMemo(
    () => new Map(resolvedLineItems(detail).map((l) => [l.lineNumber, l.itemName?.trim() || "—"])),
    [detail],
  );
  const groups = useMemo(() => {
    const byLine = new Map<number, QuotationAttachment[]>();
    for (const file of attachments) {
      const n = file.lineNumber ?? 0;
      byLine.set(n, [...(byLine.get(n) ?? []), file]);
    }
    return [...byLine.entries()].sort(([a], [b]) => a - b);
  }, [attachments]);

  const download = async (file: QuotationAttachment) => {
    setDownloadError(null);
    setDownloading(file.id);
    try {
      await downloadStoredAttachment(file.storageKey, file.fileName);
    } catch (failure: unknown) {
      setDownloadError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">File đính kèm</h2>
        {!loading && !error ? (
          <p className="text-sm text-[var(--color-text-muted)]" data-testid="files-count">
            {attachments.length} tệp
          </p>
        ) : null}
      </div>
      {error ? <Notice tone="error" testId="files-error">{error}</Notice> : null}
      {loading ? (
        <ListSkeleton rows={3} title="Tệp đính kèm" />
      ) : attachments.length === 0 && !error ? (
        <ListEmptyState message="Báo giá chưa có tệp đính kèm" />
      ) : (
        <div className="space-y-4">
          {groups.map(([lineNumber, files]) => (
            <section key={lineNumber} data-testid={`files-line-${lineNumber}`}>
              <p className="mb-2 font-semibold">
                Dòng {lineNumber} — {itemNames.get(lineNumber) ?? "—"}
              </p>
              <ul className="space-y-2">
                {files.map((file) => (
                  <li key={file.id} data-testid="files-item">
                    <AttachmentItemCard
                      fileName={file.fileName}
                      subtitle={`${ATTACHMENT_SECTION_LABEL[file.section] ?? file.section} · ${file.uploadedBy}`}
                      fileSizeBytes={file.fileSizeBytes}
                      uploadedAt={file.uploadedAt}
                      mimeType={file.mimeType}
                      fileExtension={file.fileExtension}
                      state="read-only"
                      onDownload={() => void download(file)}
                      downloading={downloading === file.id}
                      downloadTestId={`files-download-${file.id}`}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Card>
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
              <p className="font-semibold">{workflowActionLabel(item.actionType)}</p>
              <p className="text-sm text-[var(--color-text-muted)]">
                {formatDateTime(item.actionAt)} · {item.actorUsername} · {workflowStatusLabel((item.toStatus ?? item.fromStatus) as WorkflowStatus)}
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
