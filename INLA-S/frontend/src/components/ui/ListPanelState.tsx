import { Bm02LineItemsSkeleton } from "../../pages/quotation/Bm02LineItemsEditor";
import { CollapseChevron } from "./CollapsibleSection";
import {
  ActionsSkeleton,
  LoadingFieldGrid,
  SkeletonBar,
  type LoadingFieldSpec,
} from "./Skeleton";
import type { FieldIconKind } from "./fieldIcons";
import { DEFAULT_TABLE_EMPTY_MESSAGE } from "./TableEmptyState";

export function ListEmptyState({
  message = DEFAULT_TABLE_EMPTY_MESSAGE,
  hint,
}: {
  message?: string;
  hint?: string;
}) {
  return (
    <div
      className="mt-4 grid min-h-[160px] place-items-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] bg-white px-6 py-10 text-center"
      role="status"
      aria-live="polite"
    >
      <div>
        <p className="font-[family-name:var(--font-serif)] text-lg font-semibold text-[var(--color-text-strong)]">{message}</p>
        {hint ? <p className="mt-2 text-sm text-[var(--color-text-muted)]">{hint}</p> : null}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4, title = "Danh sách" }: { rows?: number; title?: string }) {
  return (
    <div
      className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-4"
      aria-busy="true"
      aria-label={`Đang tải ${title.toLowerCase()}`}
    >
      <h3 className="text-sm font-semibold text-[var(--color-text-strong)]">{title}</h3>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="rounded border border-[var(--color-border)] px-3 py-3">
          <SkeletonBar preset="barWide" className="mb-2" />
          <SkeletonBar preset="barNarrow" />
        </div>
      ))}
    </div>
  );
}

const QUOTE_REQUEST_INFO_FIELDS: LoadingFieldSpec[] = [
  "product",
  "contact",
  "quantity",
  "date",
  "note",
  "note",
  { iconKind: "note", multiline: true },
];

export function QuoteRequestPageSkeleton() {
  return (
    <section
      className="rounded-[var(--radius-md)] border-2 border-[#6b7280] bg-white p-6 shadow-[var(--shadow-card)]"
      aria-busy="true"
      aria-label="Đang tải yêu cầu Sales"
    >
      <fieldset className="form-section-gap rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 pb-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border)] py-3">
          <SkeletonBar preset="barWide" className="h-5 w-48 max-w-[70%]" aria-hidden />
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[var(--color-text-muted)]" aria-hidden>
            <CollapseChevron open />
          </span>
        </div>
        <LoadingFieldGrid fields={QUOTE_REQUEST_INFO_FIELDS} className="pt-3" />
      </fieldset>
      <div className="mt-4">
        <Bm02LineItemsSkeleton />
      </div>
    </section>
  );
}

const CUSTOMER_TAB_LABELS = ["Thông tin", "Người liên hệ", "Sales liên quan", "Báo giá", "Lịch sử thay đổi"] as const;

const CUSTOMER_DETAIL_FIELD_SPECS = [
  "customer",
  "text",
  "tax",
  "phone",
  "email",
  "address",
  "text",
  "user",
] as const satisfies readonly FieldIconKind[];

export function CustomerLayoutSkeleton({ code }: { code?: string | null }) {
  return (
    <div aria-busy="true" aria-label="Đang tải khách hàng">
      <section className="mb-4 flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="min-w-0 flex-1 space-y-2">
          {code ? (
            <p className="text-xs text-[var(--color-text-muted)]">{code}</p>
          ) : (
            <SkeletonBar preset="barNarrow" className="h-3.5 w-28" />
          )}
          <SkeletonBar preset="barWide" className="h-8 w-full max-w-md" />
          <SkeletonBar preset="pill" className="mt-1" />
        </div>
        <ActionsSkeleton />
      </section>
      <div className="flex gap-1 overflow-x-auto border-b border-[var(--color-border)]">
        {CUSTOMER_TAB_LABELS.map((label) => (
          <span
            key={label}
            className="border-b-2 border-transparent px-4 py-3 text-sm whitespace-nowrap text-[var(--color-text-muted)]"
          >
            {label}
          </span>
        ))}
      </div>
      <div className="pt-6">
        <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-6 shadow-[var(--shadow-card)]">
          <h2 className="mb-4 text-base font-semibold text-[var(--color-text-strong)]">Thông tin khách hàng</h2>
          <LoadingFieldGrid fields={CUSTOMER_DETAIL_FIELD_SPECS} />
        </section>
      </div>
    </div>
  );
}
