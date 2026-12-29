import { useMemo } from "react";
import { useAuth } from "../../../auth/AuthContext";
import { canAccessPath, mapPermittedURLs } from "../../../auth/cognito";
import { Button } from "../../../components/ui/Button";
import { lineItemsFromDetail } from "../../../lib/lineItems";
import { useFreshLineCaches } from "../../../lib/useFreshLineCaches";
import { Bm02LineItemsView } from "../Bm02LineItemsView";
import { QuoteRequestViewLoading } from "../QuoteRequestViewLoading";
import { canPrintForm } from "../canPrintForm";
import { PrintFormButton } from "../PrintFormButton";
import { useQuotationContext, useQuotationDetailWhenReady } from "../quotationContext";

/** View-only alignment. The cells live in the shared editor; these rules stay on this screen. */
const SALE_VIEW_ALIGN_CSS = `
.sale-view-form .bm02-summary-body-table tbody td:nth-child(3),
.sale-view-form .bm02-summary-body-table tbody td:nth-child(4),
.sale-view-form .bm02-summary-body-table tbody td:nth-child(10),
.sale-view-form .bm02-summary-body-table tbody td:nth-child(3) span,
.sale-view-form .bm02-summary-body-table tbody td:nth-child(4) span,
.sale-view-form .bm02-summary-body-table tbody td:nth-child(10) span {
  text-align: center;
}
.sale-view-form .bm02-production-table col,
.sale-view-form .bm02-production-table th {
  width: 12.5% !important;
}
.sale-view-form .bm02-production-table tbody td {
  text-align: center;
  vertical-align: middle;
}
.sale-view-form .bm02-production-table tbody td span,
.sale-view-form .bm02-production-table tbody td > div {
  display: flex;
  width: 100%;
  min-height: 2.25rem;
  align-items: center;
  justify-content: center;
  text-align: center;
}
`;

export function SaleViewForm() {
  const { code } = useQuotationContext();
  useFreshLineCaches(code);
  const detail = useQuotationDetailWhenReady();
  const viewLineItems = useMemo(
    () => (detail ? lineItemsFromDetail(detail) : []),
    [detail],
  );
  const { user } = useAuth();
  if (!detail) {
    return <QuoteRequestViewLoading />;
  }
  const canOpenSimilar = Boolean(
    user && canAccessPath(mapPermittedURLs(user.groups), "/quotations/similar-product"),
  );

  return (
    <section className="sale-view-form min-w-0 max-w-full rounded-[var(--radius-md)] border-2 border-[#6b7280] bg-white p-6 shadow-[var(--shadow-card)]">
      <style>{SALE_VIEW_ALIGN_CSS}</style>
      <h2 className="sr-only" data-testid="sales-form-title">
        Form Sales
      </h2>
      <div className="min-w-0 max-w-full">
        <Bm02LineItemsView
          rows={viewLineItems}
          quotationCode={code}
          attachmentCycleId={detail.quotation.currentCycleId ?? undefined}
          expandHeader={canPrintForm("sales", detail.quotation.workflowStatus) ? <PrintFormButton code={code} form="sales" compact /> : undefined}
        />
      </div>
      {canOpenSimilar ? (
        <div className="mt-6 flex flex-col gap-2 text-center sm:flex-row sm:flex-wrap">
          <Button to={`/quotations/similar-product?source=${encodeURIComponent(code)}`} variant="secondary">
            Báo giá tương tự theo sản phẩm
          </Button>
          <Button to={`/quotations/similar-customer?source=${encodeURIComponent(code)}`} variant="ghost">
            Báo giá tương tự theo khách hàng
          </Button>
        </div>
      ) : null}
    </section>
  );
}