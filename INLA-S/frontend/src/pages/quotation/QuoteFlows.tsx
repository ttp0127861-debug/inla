import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  cloneQuotation,
  getQuotation,
  getRevision,
  prepareResubmit,
  resubmitSubmit,
  similarByCustomer,
  similarByProduct,
  quotationsErrorMessage,
  type Quotation,
} from "../../api/quotations";
import { Badge } from "../../components/ui/Badge";
import { CycleTypeBadge } from "../../components/ui/CycleTypeBadge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/DataTable";
import { Field } from "../../components/ui/Field";
import { ViewOnlyField } from "../../components/ui/ViewOnlyField";
import { ListEmptyState, ListSkeleton } from "../../components/ui/ListPanelState";
import { Modal } from "../../components/ui/Modal";
import { resolvedLineItems } from "../../lib/lineItems";
import { isQuotationCode } from "../../lib/quotationCode";
import { businessOutcomeLabel, businessOutcomeTone } from "../../lib/quotationLabels";
import { quoteHref, useQuotationCode } from "./quotationContext";
import { useAuth } from "../../auth/AuthContext";
import { quotationListLinkTo } from "../../lib/quotationAccess";
import { QuotationLayout } from "./QuotationLayout";
import { QuoteListPage, QuoteRequestPage } from "./QuotePages";

function sourceFromQuery(search: URLSearchParams): string | null {
  const raw = search.get("source");
  if (!raw) return null;
  const decoded = decodeURIComponent(raw);
  return isQuotationCode(decoded) ? decoded : null;
}

export function QuoteClonePage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const source = sourceFromQuery(search);
  const [sourceDetail, setSourceDetail] = useState<{ code: string; customerName: string } | null>(null);
  const [sourceIsDraft, setSourceIsDraft] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(source));
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!source) return;
    setLoading(true);
    setLoadFailed(false);
    getQuotation(source)
      .then((detail) => {
        const draft = detail.quotation.workflowStatus === "draft";
        setSourceIsDraft(draft);
        if (draft) {
          setSourceDetail(null);
          setError("Không thể sao chép báo giá đang ở trạng thái nháp.");
          return;
        }
        const snap = detail.customerSnapshot;
        setSourceDetail({
          code: detail.quotation.code,
          customerName: snap?.customerName ?? detail.quotation.customerName ?? "—",
        });
      })
      .catch((loadError: unknown) => {
        setSourceDetail(null);
        setLoadFailed(true);
        setError(quotationsErrorMessage(loadError));
      })
      .finally(() => setLoading(false));
  }, [source]);

  const runClone = async () => {
    if (!source) {
      setError("Thiếu hoặc sai mã báo giá nguồn.");
      return;
    }
    if (sourceIsDraft) {
      setError("Không thể sao chép báo giá đang ở trạng thái nháp.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const created = await cloneQuotation(source);
      navigate(quoteHref(created.quotation.code, "edit"));
    } catch (cloneError: unknown) {
      setError(quotationsErrorMessage(cloneError));
      setPending(false);
    }
  };

  return (
    <>
      <QuoteListPage />
      <Modal title="Sao chép báo giá" closeTo="/quotations">
        <p className="mb-4 text-sm text-[var(--color-text-body)]">
          Tạo bản nháp mới từ báo giá nguồn. Thông tin khách hàng và quy cách được sao chép; tệp đính kèm không được sao chép.
        </p>
        {error ? <p className="mb-3 text-sm text-[#b91c1c]">{error}</p> : null}
        <ViewOnlyField label="Mã báo giá nguồn" iconKind="product" value={source ?? ""} />
        <div className="mt-4">
          <ViewOnlyField label="Khách hàng" iconKind="customer" value={sourceDetail?.customerName ?? "—"} />
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button to="/quotations" variant="text">
            Hủy
          </Button>
          <Button disabled={pending || loading || loadFailed || !source || sourceIsDraft} onClick={() => void runClone()}>
            Sao chép
          </Button>
        </div>
      </Modal>
    </>
  );
}

export function QuoteResubmitPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const source = sourceFromQuery(search);
  const [reason, setReason] = useState("");
  const [detailCode, setDetailCode] = useState<string | null>(source);
  const [customerName, setCustomerName] = useState("—");
  const [spec, setSpec] = useState("—");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!source) return;
    prepareResubmit(source)
      .then((detail) => {
        setDetailCode(detail.quotation.code);
        const snap = detail.customerSnapshot;
        setCustomerName(snap?.customerName ?? detail.quotation.customerName ?? "—");
        {
          const lines = resolvedLineItems(detail);
          setSpec(
            lines.length
              ? lines.map((l) => `${l.itemName} (${l.quantity})`).join("; ")
              : detail.salesData?.boxType ?? "—",
          );
        }
      })
      .catch((loadError: unknown) => setError(quotationsErrorMessage(loadError)));
  }, [source]);

  const submit = async () => {
    if (!detailCode || !reason.trim()) {
      setError("Nhập lý do gửi lại.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const next = await resubmitSubmit(detailCode, { resubmitReason: reason.trim() });
      navigate(quoteHref(next.quotation.code));
    } catch (submitError: unknown) {
      setError(quotationsErrorMessage(submitError));
      setPending(false);
    }
  };

  return (
    <>
      <h1 className="mb-4 font-[family-name:var(--font-serif)] text-2xl font-bold text-[var(--color-brand-primary)]">
        Chuẩn bị gửi lại báo giá {detailCode ? `— ${detailCode}` : ""}
      </h1>
      <Card className="mb-4">
        <CycleTypeBadge cycleType="re_submit" />
        <p className="mt-3 text-sm">Báo giá đã bị từ chối hoặc cần vòng xử lý mới. Hoàn tất lý do và gửi lại.</p>
      </Card>
      {error ? <p className="mb-3 text-sm text-[#b91c1c]">{error}</p> : null}
      <Card>
        <div className="form-grid">
          <Field label="Lý do gửi lại" required as="textarea" value={reason} onChange={setReason} />
          <ViewOnlyField label="Khách hàng" iconKind="customer" value={customerName} />
          <ViewOnlyField label="Quy cách thùng" iconKind="dimension" value={spec} />
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button to={detailCode ? quoteHref(detailCode) : "/quotations"} variant="text">
            Hủy
          </Button>
          <Button disabled={pending} onClick={() => void submit()}>
            Gửi lại
          </Button>
        </div>
      </Card>
    </>
  );
}

function SimilarList({ title, load }: { title: string; load: (code: string) => Promise<{ quotations: Quotation[] }> }) {
  const [search] = useSearchParams();
  const source = sourceFromQuery(search);
  const { user } = useAuth();
  const [items, setItems] = useState<Quotation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!source) return;
    let active = true;
    setItems([]);
    setError(null);
    setLoading(true);
    load(source)
      .then((result) => {
        if (active) setItems(result.quotations);
      })
      .catch((loadError: unknown) => {
        if (active) setError(quotationsErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [source, load]);

  if (!source) {
    return <p className="text-sm text-[var(--color-text-muted)]">Thiếu hoặc sai mã báo giá nguồn.</p>;
  }

  return (
    <>
      <h2 className="mb-4 font-semibold">{title}</h2>
      {error ? <p className="mb-3 text-sm text-[#b91c1c]">{error}</p> : null}
      {loading ? <ListSkeleton rows={3} title="Báo giá tương tự" /> : null}
      {!loading && !error && items.length === 0 ? <ListEmptyState message="Không có báo giá tương tự" /> : null}
      <div className="form-grid form-grid--tight md:grid-cols-3">
        {items.map((row) => (
          <Link key={row.id} to={quotationListLinkTo(row.code, row, user)} className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-4">
            <p className="font-semibold text-[var(--color-action-primary)]">{row.code}</p>
            <p className="mt-1 text-sm">{row.customerName ?? "—"}</p>
            <p className="mt-2 text-xs">
              <Badge tone={businessOutcomeTone(row.businessOutcome)}>{businessOutcomeLabel(row.businessOutcome)}</Badge>
            </p>
          </Link>
        ))}
      </div>
    </>
  );
}

function SimilarRoute({ title, load }: { title: string; load: (code: string) => Promise<{ quotations: Quotation[] }> }) {
  const [search] = useSearchParams();
  const source = sourceFromQuery(search);
  if (!source) return <SimilarList title={title} load={load} />;
  return (
    <QuotationLayout code={source}>
      <SimilarList title={title} load={load} />
    </QuotationLayout>
  );
}

export function SimilarProductPage() {
  return <SimilarRoute title="Báo giá tương tự theo sản phẩm" load={similarByProduct} />;
}

export function SimilarCustomerPage() {
  return <SimilarRoute title="Báo giá tương tự theo khách hàng" load={similarByCustomer} />;
}

export function QuoteSnapshotPage() {
  const code = useQuotationCode();
  const { id: revisionParam = "" } = useParams();
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !revisionParam) return;
    getRevision(code, revisionParam)
      .then((result) => {
        setBanner(
          `Phiên bản ${result.revision.revisionCode} · ${new Date(result.revision.createdAt).toLocaleString("vi-VN")} · ${result.revision.createdBy}`,
        );
      })
      .catch(() => setBanner(null));
  }, [code, revisionParam]);

  if (!code) return null;

  return (
    <>
      {banner ? (
        <div className="mb-4 flex items-center justify-between rounded-[var(--radius-sm)] bg-[#fff7ed] px-4 py-3 text-sm">
          <span>Bạn đang xem phiên bản cũ — {banner}</span>
          <Button to={quoteHref(code, "history")} variant="secondary">
            Quay lại phiên bản hiện tại
          </Button>
        </div>
      ) : null}
      <QuotationLayout>
        <QuoteRequestPage />
      </QuotationLayout>
    </>
  );
}

export function RevisionDrawerPage() {
  return null;
}

