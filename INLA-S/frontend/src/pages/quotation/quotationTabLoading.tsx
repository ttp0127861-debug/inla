import type { ReactNode } from "react";
import { Card } from "../../components/ui/DataTable";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";
import { QaRndExpandableTableShell } from "./QaRndExpandableTableShell";
import { CONSOLIDATION_ACTIONS_HEADER, CONSOLIDATION_ACTIONS_WIDTH, CONSOLIDATION_COLUMN_HEADERS } from "./consolidationColumns";

function QuotationRoleActionBarLoading() {
  return (
    <div className="mt-6 flex justify-end gap-3">
      <SkeletonBar preset="pill" className="h-10 w-24" />
      <SkeletonBar preset="pill" className="h-10 w-28" />
    </div>
  );
}

/** Bảng SKU đang tải: header hiện ngay, chỉ ô dữ liệu (từ API) shimmer. */
function PriceFormatTableLoading() {
  return (
    <QaRndExpandableTableShell
      lines={[]}
      expanded={new Set()}
      onToggleLine={() => {}}
      summaryColumns={Object.entries(CONSOLIDATION_COLUMN_HEADERS).map(([key, header]) => ({ key, header, cell: () => null }))}
      renderExpand={() => null}
      renderRowActions={() => null}
      rowActionsHeader={<span className="sr-only">{CONSOLIDATION_ACTIONS_HEADER}</span>}
      rowActionsWidth={CONSOLIDATION_ACTIONS_WIDTH}
      testIdPrefix="executor"
      loadingRows={3}
    />
  );
}

function LoadingStack({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}

/** Shimmer tab QA: chỉ SKU đóng — khớp UI sau load, không skeleton form QA mở sẵn. */
export function QuoteQaTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab Kỹ thuật (QA - R&D)">
      <div className="form-stack">
        {[0, 1, 2].map((i) => (
          <section
            key={i}
            className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border-2 border-[#6b7280] bg-white p-4 shadow-[var(--shadow-card)]"
          >
            <LoadingStack className="min-w-0 flex-1 space-y-2">
              <SkeletonBar preset="barWide" className="h-5 w-full max-w-md" />
              <SkeletonBar preset="barNarrow" className="h-4 w-56" />
            </LoadingStack>
            <SkeletonBar preset="bar" className="h-8 w-8 shrink-0 rounded" />
          </section>
        ))}
      </div>
      <QuotationRoleActionBarLoading />
    </Card>
  );
}

export function QuoteConsolidationTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab Tổng hợp">
      <h2 className="mb-4 font-semibold">Tổng hợp Thông tin & Đơn giá</h2>
      <PriceFormatTableLoading />
      <LoadingStack className="mt-4 form-grid form-grid--2">
        <ViewOnlyFieldValueLoading label="Thuế VAT (%)" iconKind="number" />
        <ViewOnlyFieldValueLoading label="Điều khoản thanh toán" iconKind="note" />
        <ViewOnlyFieldValueLoading label="Điều kiện giao hàng (EXC-05)" iconKind="note" />
        <ViewOnlyFieldValueLoading label="Ghi chú tổng hợp (EXC-06)" iconKind="note" />
      </LoadingStack>
      <QuotationRoleActionBarLoading />
    </Card>
  );
}

export function QuoteFilesTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab File đính kèm">
      <h2 className="mb-4 font-semibold">File đính kèm</h2>
      <LoadingStack className="mt-4 space-y-2">
        <SkeletonBar preset="barWide" className="h-12" />
        <SkeletonBar preset="barWide" className="h-12" />
      </LoadingStack>
    </Card>
  );
}
