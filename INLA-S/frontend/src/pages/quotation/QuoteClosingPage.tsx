import { useMemo, useState } from "react";
import { Overlay } from "../../components/ui/Overlay";
import { useNavigate } from "react-router-dom";
import { closeQuotation, prepareResubmit, quotationsErrorMessage, type WorkflowStatus } from "../../api/quotations";
import { useAuth } from "../../auth/AuthContext";
import { canViewExecutorPrice } from "../../auth/routeAccess";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/DataTable";
import { Field } from "../../components/ui/Field";
import { resolvedLineItems } from "../../lib/bm02LineItems";
import {
  closingBody,
  closingFormErrors,
  closingLineError,
  closingLinesFromItems,
  initialClosingState,
  resubmitReasonError,
  type ClosingLine,
  type ClosingLineState,
} from "../../lib/closingForm";
import { canCloseQuotation } from "../../lib/quotationAccess";
import { businessOutcomeLabel, businessOutcomeTone } from "../../lib/quotationLabels";
import { quoteHref, useQuotationContext, useQuotationDetail, useQuotationDetailWhenReady } from "./quotationContext";

const formatVnd = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("vi-VN")} VNĐ`);

const RESULT_STATUSES: WorkflowStatus[] = ["approved", "rejected", "closed"];

/** QUO-13 — tab «Kết quả»: Sales chủ chốt won / lost theo SKU (approved) hoặc kết thúc báo giá (rejected). */
export function QuoteClosingPage() {
  const detail = useQuotationDetailWhenReady();
  if (!detail) {
    return (
      <Card aria-busy aria-label="Đang tải tab Kết quả">
        <h2 className="mb-4 font-semibold">Kết quả báo giá</h2>
      </Card>
    );
  }
  return <QuoteClosingPageBody />;
}

function QuoteClosingPageBody() {
  const { code, applyDetail } = useQuotationContext();
  const detail = useQuotationDetail();
  const { user } = useAuth();
  const status = detail.quotation.workflowStatus;
  const lines = useMemo(() => closingLinesFromItems(resolvedLineItems(detail)), [detail]);
  const canClose = canCloseQuotation(detail, user);
  const showExecutorPrice = canViewExecutorPrice(user?.groups);

  const [form, setForm] = useState<ClosingLineState[]>(() => initialClosingState(lines));
  const [formFor, setFormFor] = useState(detail);
  if (formFor !== detail) {
    setFormFor(detail);
    setForm(initialClosingState(lines));
  }
  const [confirming, setConfirming] = useState(false);
  const [requoting, setRequoting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!RESULT_STATUSES.includes(status)) {
    return (
      <Card>
        <h2 className="mb-2 font-semibold">Kết quả báo giá</h2>
        <p className="text-sm text-[var(--color-text-muted)]" data-testid="closing-not-ready">
          Báo giá chưa có kết quả. Sales chốt kết quả sau khi EXECUTOR Hoàn thành tổng hợp.
        </p>
      </Card>
    );
  }

  const errors = status === "approved" && canClose ? closingFormErrors(form, lines) : [];
  const patch = (lineNumber: number, update: Partial<ClosingLineState>) =>
    setForm((prev) => prev.map((l) => (l.lineNumber === lineNumber ? { ...l, ...update } : l)));

  const submit = async () => {
    setPending(true);
    setError(null);
    try {
      applyDetail(await closeQuotation(code, status === "approved" ? closingBody(form) : {}));
      setConfirming(false);
    } catch (closeError: unknown) {
      setError(quotationsErrorMessage(closeError));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Kết quả báo giá</h2>
        {status === "closed" ? (
          <Badge tone={businessOutcomeTone(detail.quotation.businessOutcome)}>
            {businessOutcomeLabel(detail.quotation.businessOutcome)}
          </Badge>
        ) : null}
      </div>
      {status === "approved" && !canClose ? (
        <p className="mb-4 text-sm text-[var(--color-text-muted)]" data-testid="closing-waiting">
          Chờ Sales phụ trách chốt kết quả với khách hàng.
        </p>
      ) : null}
      {status === "rejected" && !canClose ? (
        <p className="mb-4 text-sm text-[var(--color-text-muted)]" data-testid="closing-waiting">
          Báo giá bị từ chối, chờ Sales phụ trách kết thúc hoặc báo giá lại.
        </p>
      ) : null}
      {error ? (
        <p className="mb-4 whitespace-pre-line text-sm text-[#b91c1c]" data-testid="closing-error-banner">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        {lines.map((line) => (
          <ClosingLineCard
            key={line.lineNumber}
            line={line}
            status={status}
            editable={status === "approved" && canClose}
            state={form.find((f) => f.lineNumber === line.lineNumber)}
            showExecutorPrice={showExecutorPrice}
            closingData={
              resolvedLineItems(detail).find((i) => i.lineNumber === line.lineNumber)?.closingData ?? null
            }
            onChange={(update) => patch(line.lineNumber, update)}
          />
        ))}
      </div>

      {status === "approved" && canClose ? (
        <>
          {/* Lỗi hiện ngay dưới từng dòng; không liệt kê lại «Chưa submit được» dưới form. */}
          <div className="mt-6 flex justify-end">
            <Button disabled={pending || errors.length > 0} onClick={() => setConfirming(true)} testId="closing-submit">
              Submit
            </Button>
          </div>
        </>
      ) : null}
      {status === "rejected" && canClose ? (
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" disabled={pending} onClick={() => setRequoting(true)} testId="closing-resubmit">
            Báo giá lại
          </Button>
          <Button variant="error" disabled={pending} onClick={() => setConfirming(true)} testId="closing-end">
            Kết thúc báo giá
          </Button>
        </div>
      ) : null}

      {requoting ? <ResubmitDialog code={code} onCancel={() => setRequoting(false)} /> : null}

      {confirming ? (
        <ClosingConfirmDialog
          code={code}
          approved={status === "approved"}
          pending={pending}
          error={error}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
          onConfirm={() => void submit()}
        />
      ) : null}
    </Card>
  );
}

function ClosingLineCard({
  line,
  status,
  editable,
  state,
  showExecutorPrice,
  closingData,
  onChange,
}: {
  line: ClosingLine;
  status: WorkflowStatus;
  editable: boolean;
  state: ClosingLineState | undefined;
  /** QA và R&D không xem đơn giá EXECUTOR và giá bán thực tế. */
  showExecutorPrice: boolean;
  closingData: { won: boolean | null; actualUnitPrice: number | null; lostReason: string | null } | null;
  onChange: (update: Partial<ClosingLineState>) => void;
}) {
  const n = line.lineNumber;
  const lineError = editable && state ? closingLineError(state, line.unitPrice) : null;
  return (
    <section
      className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-4"
      data-testid={`closing-line-${n}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            Dòng {n} — {line.itemName}
          </p>
          {showExecutorPrice || line.executorRejected ? (
            <p className="text-sm text-[var(--color-text-muted)]" data-testid={`closing-unit-price-${n}`}>
              {line.executorRejected ? "EXECUTOR từ chối" : `Đơn giá EXECUTOR: ${formatVnd(line.unitPrice)}`}
            </p>
          ) : null}
        </div>
        {line.executorRejected ? (
          <span className="font-medium text-[#b91c1c]" data-testid={`closing-rejected-${n}`}>
            Đã từ chối
          </span>
        ) : editable && state ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={state.won}
              onChange={(e) =>
                onChange(e.target.checked ? { won: true, lostReason: "" } : { won: false, actualUnitPrice: "" })
              }
              data-testid={`closing-won-${n}`}
            />
            <span data-testid={`closing-won-label-${n}`}>{state.won ? "won" : "lost"}</span>
          </label>
        ) : status === "closed" && closingData?.won != null ? (
          <span
            className={`font-medium ${closingData.won ? "text-[#047857]" : "text-[#b91c1c]"}`}
            data-testid={`closing-result-${n}`}
          >
            {closingData.won ? "won" : "lost"}
          </span>
        ) : null}
      </div>

      {line.executorRejected && line.executorRejectionReason ? (
        <p className="mt-2 whitespace-pre-line text-sm" data-testid={`closing-rejection-reason-${n}`}>
          Lý do từ chối: {line.executorRejectionReason}
        </p>
      ) : null}

      {editable && state ? (
        <div className="mt-3 max-w-xl">
          {state.won ? (
            <Field
              label="Giá bán thực tế (VNĐ)"
              iconKind="money"
              required
              requiredInside
              value={state.actualUnitPrice}
              onChange={(v) => onChange({ actualUnitPrice: v })}
              error={lineError ?? undefined}
              testId={`closing-actual-price-${n}`}
            />
          ) : (
            <Field
              label="Lý do lost"
              iconKind="note"
              as="textarea"
              rows={3}
              required
              requiredInside
              value={state.lostReason}
              onChange={(v) => onChange({ lostReason: v })}
              error={lineError ?? undefined}
              testId={`closing-lost-reason-${n}`}
            />
          )}
        </div>
      ) : null}

      {showExecutorPrice && status === "closed" && closingData?.won === true ? (
        <p className="mt-2 text-sm" data-testid={`closing-actual-price-view-${n}`}>
          Giá bán thực tế: {formatVnd(closingData.actualUnitPrice)}
        </p>
      ) : null}
      {status === "closed" && closingData?.won === false ? (
        <p className="mt-2 whitespace-pre-line text-sm" data-testid={`closing-lost-reason-view-${n}`}>
          Lý do lost: {closingData.lostReason ?? "—"}
        </p>
      ) : null}
    </section>
  );
}

/** «Báo giá lại»: nhập lý do → `POST …/resubmit/prepare` → báo giá về nháp, mở form sửa để gửi duyệt lại. */
function ResubmitDialog({ code, onCancel }: { code: string; onCancel: () => void }) {
  const { applyDetail } = useQuotationContext();
  const navigate = useNavigate();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonError = resubmitReasonError(reason);

  const submit = async () => {
    setTouched(true);
    if (reasonError) return;
    setPending(true);
    setError(null);
    try {
      applyDetail(await prepareResubmit(code, reason.trim()));
      navigate(quoteHref(code, "edit"));
    } catch (prepareError: unknown) {
      setError(quotationsErrorMessage(prepareError));
      setPending(false);
    }
  };

  return (
    <Overlay testId="resubmit-dialog">
      <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
        <header className="border-b border-[var(--color-border)] px-6 py-4">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
            Báo giá lại
          </h2>
        </header>
        <div className="px-6 py-5">
          <p className="mb-4 text-sm">
            Báo giá <span className="font-semibold">{code}</span> sẽ trở về Bản nháp để bạn sửa và gửi xử lý lại.
          </p>
          <Field
            label="Lý do gửi lại"
            iconKind="note"
            as="textarea"
            rows={4}
            required
            requiredInside
            labelOnHover={false}
            showStaticLabel
            value={reason}
            onChange={setReason}
            error={touched ? (reasonError ?? undefined) : undefined}
            testId="resubmit-reason"
          />
          {error ? (
            <p className="mt-3 whitespace-pre-line text-sm text-[#b91c1c]" data-testid="resubmit-error">
              {error}
            </p>
          ) : null}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="text" disabled={pending} onClick={onCancel} testId="resubmit-cancel">
              Hủy
            </Button>
            <Button loading={pending} disabled={pending} onClick={() => void submit()} testId="resubmit-confirm">
              Xác nhận
            </Button>
          </div>
        </div>
      </section>
    </Overlay>
  );
}

function ClosingConfirmDialog({
  code,
  approved,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  code: string;
  approved: boolean;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Overlay testId="closing-confirm">
      <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
        <header className="border-b border-[var(--color-border)] px-6 py-4">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
            {approved ? "Xác nhận chốt kết quả" : "Xác nhận kết thúc báo giá"}
          </h2>
        </header>
        <div className="px-6 py-5">
          <p className="text-sm">
            Báo giá <span className="font-semibold">{code}</span> sẽ chuyển sang trạng thái Đã kết thúc. Thao tác này
            không thể hoàn tác.
          </p>
          {error ? <p className="mt-3 whitespace-pre-line text-sm text-[#b91c1c]">{error}</p> : null}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="text" disabled={pending} onClick={onCancel}>
              Hủy
            </Button>
            <Button loading={pending} disabled={pending} onClick={onConfirm} testId="closing-confirm-submit">
              Xác nhận
            </Button>
          </div>
        </div>
      </section>
    </Overlay>
  );
}
