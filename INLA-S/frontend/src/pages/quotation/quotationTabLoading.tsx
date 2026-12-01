import type { ReactNode } from "react";
import { Card } from "../../components/ui/DataTable";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { ViewOnlyFieldValueLoading } from "../../components/ui/ViewOnlyField";

function QuotationRoleActionBarLoading() {
  return (
    <div className="mt-6 flex justify-end gap-3">
      <SkeletonBar preset="pill" className="h-10 w-24" />
      <SkeletonBar preset="pill" className="h-10 w-28" />
    </div>
  );
}

function PriceFormatTableLoading() {
  return <SkeletonBar preset="barWide" className="h-40 w-full min-w-[720px]" />;
}

function LoadingStack({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}

function LoadingFieldGrid({
  fields,
  className,
}: {
  fields: ("note" | "customer" | "quantity" | "money" | "number" | "product" | "address")[];
  className?: string;
}) {
  return (
    <div className={`form-grid form-grid--tight ${className ?? ""}`.trim()}>
      {fields.map((iconKind, index) => (
        <ViewOnlyFieldValueLoading key={index} label="…" iconKind={iconKind} />
      ))}
    </div>
  );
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
      <h2 className="mb-4 font-semibold">Tổng hợp Thông tin & Đơn giá (PRICE-FORMAT)</h2>
      <PriceFormatTableLoading />
      <LoadingStack className="mt-4 form-grid form-grid--2">
        <ViewOnlyFieldValueLoading label="Điều kiện giao hàng (EXC-05)" iconKind="note" />
        <ViewOnlyFieldValueLoading label="Ghi chú tổng hợp (EXC-06)" iconKind="note" />
      </LoadingStack>
      <QuotationRoleActionBarLoading />
    </Card>
  );
}

export function QuoteAccountingTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab Kế toán">
      <h2 className="mb-4 font-semibold">Xử lý Tài chính & Chốt Giá trị Báo giá</h2>
      <div className="form-grid form-grid--2">
        <ViewOnlyFieldValueLoading label="Tổng số lượng đặt hàng" iconKind="quantity" />
        <ViewOnlyFieldValueLoading label="Đơn giá theo dòng (từ tổng hợp)" iconKind="note" />
        <ViewOnlyFieldValueLoading label="Giá trị báo giá cuối" iconKind="money" />
        <ViewOnlyFieldValueLoading label="Thuế VAT (%)" iconKind="number" />
        <ViewOnlyFieldValueLoading label="Điều khoản thanh toán" iconKind="note" />
        <ViewOnlyFieldValueLoading label="Điều chỉnh tài chính" iconKind="money" />
        <ViewOnlyFieldValueLoading label="Ghi chú kế toán" iconKind="note" />
      </div>
      <QuotationRoleActionBarLoading />
    </Card>
  );
}

export function QuoteApprovalTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab Phê duyệt">
      <h2 className="mb-4 font-semibold">Phê duyệt Báo giá</h2>
      <LoadingStack className="mb-4 form-grid form-grid--tight md:grid-cols-3">
        <SkeletonBar preset="barWide" className="h-12" />
        <SkeletonBar preset="barWide" className="h-12" />
        <SkeletonBar preset="barWide" className="h-12" />
      </LoadingStack>
      <ViewOnlyFieldValueLoading label="Ý kiến phê duyệt" iconKind="note" />
      <div className="mt-4">
        <ViewOnlyFieldValueLoading label="Lý do từ chối" iconKind="note" />
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <SkeletonBar preset="pill" className="h-10 w-32" />
        <SkeletonBar preset="pill" className="h-10 w-32" />
      </div>
    </Card>
  );
}

export function QuoteFilesTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải tab Tệp đính kèm">
      <h2 className="mb-4 font-semibold">Tệp đính kèm</h2>
      <SkeletonBar preset="barNarrow" className="mb-4 h-9 w-48" />
      <SkeletonBar preset="barWide" className="h-24 w-full max-w-xl" />
      <LoadingStack className="mt-4 space-y-2">
        <SkeletonBar preset="barWide" className="h-12" />
        <SkeletonBar preset="barWide" className="h-12" />
      </LoadingStack>
    </Card>
  );
}

export function QuoteDevelopmentMinutesTabLoading() {
  return (
    <Card aria-busy aria-label="Đang tải biên bản PTDSP">
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Việc B — nội dung họp phát triển sản phẩm. Tiêu chuẩn QA và phương án R&D mirror theo từng dòng từ tab QA / R&D.
      </p>
      <LoadingFieldGrid fields={["note", "note", "note", "note"]} className="md:grid-cols-2" />
      <QuotationRoleActionBarLoading />
    </Card>
  );
}