import { useCallback, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { Quotation } from "../../api/quotations";
import { Badge } from "../../components/ui/Badge";
import { HoverTooltip } from "../../components/ui/HoverTooltip";
import { businessOutcomeLabel, businessOutcomeTone } from "../../lib/quotationLabels";

function lostReasonFromQuotation(q: Pick<Quotation, "businessOutcomeReason" | "lostReason">): string | null {
  const raw = q.businessOutcomeReason ?? q.lostReason;
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  return t.length > 0 ? t : null;
}

export function businessOutcomeListCell(
  q: Pick<Quotation, "businessOutcome" | "businessOutcomeReason" | "lostReason">,
): ReactNode {
  const label = businessOutcomeLabel(q.businessOutcome);
  const badge = <Badge tone={businessOutcomeTone(q.businessOutcome)}>{label}</Badge>;
  if (q.businessOutcome !== "lost") {
    return badge;
  }
  const reason = lostReasonFromQuotation(q);
  const title = reason ?? "Chưa có lý do từ máy chủ (TODO: API businessOutcomeReason / lostReason)";
  return (
    <HoverTooltip
      title={title}
      lines={reason ? [title] : ["Chưa có lý do từ máy chủ", "TODO backend: businessOutcomeReason / lostReason trên list."]}
    >
      <span className="inline-flex cursor-help">{badge}</span>
    </HoverTooltip>
  );
}

export function useQuotationApiNavigation() {
  const navigate = useNavigate();
  return useCallback((error: unknown) => {
    if (typeof error === "object" && error !== null && "status" in error) {
      const status = Number((error as { status: number }).status);
      if (status === 404) {
        navigate("/shared/not-found", { replace: true });
        return true;
      }
      if (status === 403) {
        navigate("/shared/forbidden", { replace: true });
        return true;
      }
    }
    return false;
  }, [navigate]);
}
