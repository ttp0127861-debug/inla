import { HoverTooltip } from "../../components/ui/HoverTooltip";
import type { QaLinePayload, RndLinePayload } from "../../lib/qaRndLineData";

/** Blue underlined section label (not a real link — default cursor). */
export const qaRndFakeLinkLabelClass =
  "cursor-default text-sm font-semibold text-[var(--color-action-primary)] underline decoration-[var(--color-action-primary)] underline-offset-2";

/** Top-level «Phân tích QA / R&D» accordion toggles. */
export const qaRndAnalysisToggleClass =
  "mb-2 inline-flex cursor-pointer items-center gap-1 text-left text-base font-semibold text-[var(--color-text-strong)]";

/** Nested section toggles (Sóng, In ấn, …) — same visual as fake link, still clickable. */
export const qaRndNestedSectionToggleClass =
  "mb-2 inline-flex cursor-pointer items-center gap-1 text-left text-sm font-semibold text-[var(--color-action-primary)] underline decoration-[var(--color-action-primary)] underline-offset-2";

export function LineCollapseToggle({ open }: { open: boolean }) {
  const label = open ? "Thu gọn" : "Mở rộng";
  return (
    <HoverTooltip title={label}>
      <span className="grid h-8 w-8 shrink-0 place-items-center text-[var(--color-text-muted)]" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`h-5 w-5 ${open ? "" : "rotate-180"}`} aria-hidden>
          <path d="M6 14l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </HoverTooltip>
  );
}

export function patchQaLine(rows: QaLinePayload[], lineNumber: number, patch: Partial<QaLinePayload>): QaLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export function patchRndLine(rows: RndLinePayload[], lineNumber: number, patch: Partial<RndLinePayload>): RndLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export const PRINT_TITLES = {
  qa: "Tiêu chuẩn kiểm soát chất lượng",
  rnd: "Phương án sản xuất tiêu chuẩn",
} as const;

export function PrintFormButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="print-hide inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--color-border)] bg-white px-2 py-1 text-xs font-semibold text-[var(--color-text-strong)]"
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4" aria-hidden>
        <path d="M6 9V4h12v5" strokeLinejoin="round" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <path d="M6 14h12v6H6z" />
      </svg>
      {label}
    </button>
  );
}

export function truncateSummary(text: string, max = 28): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}