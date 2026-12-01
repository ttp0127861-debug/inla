import { Bm02LineItemsSkeleton } from "./Bm02LineItemsEditor";

/** View tab “Yêu cầu Sales”: bảng BM02 shimmer; liên hệ ở QuotationLayout header. */
export function QuoteRequestViewLoading() {
  return (
    <section
      className="min-w-0 max-w-full rounded-[var(--radius-md)] border-2 border-[#6b7280] bg-white p-6 shadow-[var(--shadow-card)]"
      aria-busy="true"
      aria-label="Đang tải yêu cầu Sales"
    >
      <Bm02LineItemsSkeleton />
    </section>
  );
}