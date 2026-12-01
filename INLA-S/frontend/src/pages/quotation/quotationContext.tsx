import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  getQuotation,
  quotationsErrorMessage,
  type QuotationDetailResponse,
} from "../../api/quotations";
import { useAuth } from "../../auth/AuthContext";
import { canAdminCancelQuotation, canViewQuotationDetail, viewerIsAdmin } from "../../lib/quotationAccess";
import { Button } from "../../components/ui/Button";
import { QuotationCancelDialog, useQuotationApiNavigation } from "./quotationListUi";
import { quoteTabs, TabRow } from "../../components/ui/Tabs";
import { Badge } from "../../components/ui/Badge";
import { SkeletonBar } from "../../components/ui/Skeleton";
import { CycleTypeBadge } from "../../components/ui/CycleTypeBadge";
import { SlaIndicatorBadge } from "../../components/ui/SlaIndicatorBadge";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { isQuotationCode } from "../../lib/quotationCode";
import {
  activeSlaTask,
  businessOutcomeLabel,
  businessOutcomeTone,
  slaAlertLabel,
} from "../../lib/quotationLabels";

export function useQuotationCode(): string | null {
  const { code } = useParams();
  const decoded = code ? decodeURIComponent(code) : "";
  if (!isQuotationCode(decoded)) return null;
  return decoded;
}

export function quoteHref(code: string, segment?: string): string {
  const base = `/quotations/${encodeURIComponent(code)}`;
  return segment ? `${base}/${segment}` : base;
}

type QuotationCtx = {
  code: string;
  detail: QuotationDetailResponse | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  applyDetail: (next: QuotationDetailResponse) => void;
};

const QuotationContext = createContext<QuotationCtx | null>(null);

export function useQuotationContext(): QuotationCtx {
  const ctx = useContext(QuotationContext);
  if (!ctx) throw new Error("QuotationContext missing");
  return ctx;
}

/** Detail sau khi QuotationLayout đã fetch xong; null trong lúc đầu tab tự render skeleton của màn đó. */
export function useQuotationDetailWhenReady(): QuotationDetailResponse | null {
  const { detail, loading } = useQuotationContext();
  if (loading || detail == null) return null;
  return detail;
}

/** Chỉ gọi khi chắc chắn đã có detail (con của tab đã qua guard). */
export function useQuotationDetail(): QuotationDetailResponse {
  const { detail } = useQuotationContext();
  if (detail == null) {
    throw new Error("Quotation detail is not loaded");
  }
  return detail;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN");
}

function viewerIsSales(groups: string[] | undefined): boolean {
  return Boolean(groups?.includes("SALES"));
}

function Notice({ children }: { tone: "error"; children: string }) {
  return <p className="mb-4 rounded-[var(--radius-sm)] bg-[#fef2f2] p-3 text-sm text-[#b91c1c]">{children}</p>;
}

export function QuotationDetailRoute({ children }: { children: ReactNode }) {
  return <QuotationLayout>{children}</QuotationLayout>;
}

export function QuotationLayout({ children, code: codeOverride }: { children: ReactNode; code?: string }) {
  const paramCode = useQuotationCode();
  const code = codeOverride ?? paramCode;
  const { user } = useAuth();
  const navigateApiError = useQuotationApiNavigation();
  const [detail, setDetail] = useState<QuotationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ code: string } | null>(null);
  const hideSalesOwner = viewerIsSales(user?.groups);

  const reload = useCallback(async () => {
    if (!code) return;
    const next = await getQuotation(code);
    setDetail(next);
  }, [code]);

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);
    setError(null);
    getQuotation(code)
      .then((result) => {
        if (!active) return;
        setDetail(result);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (navigateApiError(loadError)) return;
        setError(quotationsErrorMessage(loadError));
        setDetail(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (!code) {
    return <Navigate to="/shared/not-found" replace />;
  }

  const quotation = detail?.quotation;
  if (!loading && quotation && !canViewQuotationDetail(quotation, user)) {
    return <Navigate to="/shared/forbidden" replace />;
  }
  const slaTask = detail ? activeSlaTask(detail.tasks) : null;
  const snap = detail?.customerSnapshot;
  const headerCustomerName = quotation?.customerName?.trim() || "";
  const headerCustomerCode = quotation?.customerCode?.trim() || "";
  const customerName = headerCustomerName || snap?.customerName?.trim() || "—";
  const customerCode = headerCustomerCode || snap?.customerCode?.trim() || "";
  const contactFullName =
    quotation?.contactFullName?.trim() || snap?.contactFullName?.trim() || "—";

  const ctxValue: QuotationCtx = {
    code,
    detail,
    loading,
    error,
    reload,
    applyDetail: setDetail,
  };

  return (
    <QuotationContext.Provider value={ctxValue}>
      <section className="mb-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-5 shadow-[var(--shadow-card)]" aria-busy={loading}>
        <h1 className="text-center font-[family-name:var(--font-serif)] text-2xl font-bold text-[var(--color-brand-primary)]">
          {code}
        </h1>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-[var(--color-text-body)]">
            Khách hàng:{" "}
            {loading ? (
              <SkeletonBar preset="barWide" className="inline-block h-4 w-40 align-middle" aria-hidden />
            ) : customerCode ? (
              <Link
                to={`/customers/${encodeURIComponent(customerCode)}`}
                className="font-medium text-[var(--color-action-primary)] hover:underline"
              >
                {customerName}
              </Link>
            ) : (
              customerName
            )}
            {!hideSalesOwner ? (
              <span className="mt-1 block text-[var(--color-text-muted)]">
                Sales phụ trách:{" "}
                {loading ? (
                  <SkeletonBar preset="barNarrow" className="inline-block h-4 w-48 align-middle" aria-hidden />
                ) : (
                  (quotation?.salesOwnerUsername ?? "—")
                )}
              </span>
            ) : null}
            <span className="mt-1 block text-[var(--color-text-muted)]">
              Người liên hệ:{" "}
              {loading ? (
                <SkeletonBar preset="barWide" className="inline-block h-4 w-36 align-middle" aria-hidden />
              ) : (
                contactFullName
              )}
            </span>
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {loading ? (
              <>
                <SkeletonBar preset="pill" />
                <SkeletonBar preset="pill" />
                <SkeletonBar preset="pill" />
              </>
            ) : quotation ? (
              <>
                <WorkflowStatusBadge status={quotation.workflowStatus} />
                {quotation.currentCycleType ? <CycleTypeBadge cycleType={quotation.currentCycleType} /> : null}
                <Badge tone={businessOutcomeTone(quotation.businessOutcome)}>
                  {businessOutcomeLabel(quotation.businessOutcome)}
                </Badge>
                <SlaIndicatorBadge
                  state={slaTask?.slaAlertState && slaTask.slaAlertState !== "none" ? slaTask.slaAlertState : "normal"}
                  label={`${formatDate(quotation.createdAt)} · ${slaAlertLabel(slaTask?.slaAlertState) ?? "Trong hạn"}`}
                />
                {viewerIsAdmin(user) && canAdminCancelQuotation(quotation.workflowStatus) ? (
                  <Button variant="error-outline" onClick={() => setCancelTarget({ code: quotation.code })}>
                    Hủy báo giá
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </section>
      <div
        data-quote-sticky-tabs
        className="print-hide sticky -top-8 z-[200] -mx-6 border-b border-[var(--color-border)] bg-[var(--color-surface-background)] px-6 shadow-[0_1px_0_0_var(--color-border)] md:-mx-8 md:px-8"
      >
        <TabRow tabs={quoteTabs(code, user?.groups ?? [])} />
      </div>
      <div className="relative z-0 isolate pt-6">
        {error && !detail && !loading ? (
          <Notice tone="error">{error || "Không tìm thấy báo giá."}</Notice>
        ) : (
          children
        )}
      </div>
      <QuotationCancelDialog
        target={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => void reload()}
      />
    </QuotationContext.Provider>
  );
}
