import type { ReactNode } from "react";
import { ControlWithHoverLabel } from "./formControlChrome";
import { HoverTooltip } from "./HoverTooltip";
import { type FieldIconKind, resolveFieldIcon } from "./fieldIcons";

type CompactFormFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  icon?: ReactNode;
  iconKind?: FieldIconKind;
  type?: string;
  as?: "input" | "textarea";
  className?: string;
  errorHighlight?: boolean;
  maxLength?: number;
  rows?: number;
  placeholder?: string;
  controlTextSizeClass?: string;
  onBlur?: () => void;
  labelPlacement?: "above" | "below";
  /** BM02 detail: tránh tooltip bị cắt — dùng HoverTooltip như ô phủ bì summary. */
  useHoverTooltip?: boolean;
  tooltipPlacement?: "above" | "below" | "right";
  /** `data-testid` của ô nhập (SIT). */
  testId?: string;
};

const controlBase =
  "w-full min-w-0 rounded border border-[#d1d5db] bg-white pl-9 pr-1.5 text-sm outline-none hover:border-[#9ca3af] focus:border-[var(--color-action-primary)] focus:shadow-[0_0_0_3px_var(--color-input-ring)] disabled:bg-[#f9fafb] disabled:text-[#6b7280]";

function compactTextareaHasParagraphBreak(value: string): boolean {
  return /\r?\n/.test(value);
}

export function CompactFormField({
  label,
  value,
  onChange,
  disabled,
  icon,
  iconKind,
  type = "text",
  as = "input",
  className = "",
  errorHighlight,
  maxLength,
  rows = 1,
  placeholder,
  controlTextSizeClass = "text-sm",
  onBlur,
  labelPlacement = "above",
  useHoverTooltip = false,
  tooltipPlacement = "below",
  testId,
}: CompactFormFieldProps) {
  const resolvedIcon = resolveFieldIcon({ icon, iconKind, label, type, as });
  const border = errorHighlight ? "border-[#ef4444] bg-[#fef2f2]" : "";

  if (disabled) {
    const text = value.trim() || "—";
    const multiline = as === "textarea";
    const textareaParagraphs = multiline && compactTextareaHasParagraphBreak(text);
    const rowAlign =
      multiline && !textareaParagraphs ? "items-center" : multiline ? "items-start" : "items-center";
    const iconNudge = textareaParagraphs ? "mt-0.5" : "";
    return (
      <div className={`min-w-0 ${className}`}>
        <ControlWithHoverLabel label={label} labelPlacement={labelPlacement} className="min-w-0 w-full">
          <span className={`flex min-w-0 gap-2 ${rowAlign}`}>
            <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280] ${iconNudge}`} aria-hidden>
              {resolvedIcon}
            </span>
            <span
              className={`min-w-0 flex-1 break-words text-[#111827] ${controlTextSizeClass} ${
                multiline ? `whitespace-pre-wrap ${textareaParagraphs ? "" : "leading-5"}` : "leading-5"
              }`}
            >
              {text}
            </span>
          </span>
        </ControlWithHoverLabel>
      </div>
    );
  }

  const controlBody = (
    <>
      <span
        className={`pointer-events-none absolute left-1.5 z-[1] flex h-5 w-5 items-center justify-center text-[#6b7280] ${
          as === "textarea"
            ? controlTextSizeClass.includes("text-xs")
              ? "top-0.5"
              : "top-2"
            : "top-1/2 -translate-y-1/2"
        }`}
        aria-hidden
      >
        {resolvedIcon}
      </span>
      {as === "textarea" ? (
        <textarea
          aria-label={label}
          data-testid={testId}
          placeholder={placeholder}
          className={`${controlBase} ${controlTextSizeClass} min-h-[var(--form-control-h)] w-full resize-y py-1 ${border}`}
          rows={rows}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      ) : (
        <input
          aria-label={label}
          data-testid={testId}
          type={type}
          placeholder={placeholder}
          className={`${controlBase} ${controlTextSizeClass} h-[var(--form-control-h)] w-full ${border}`}
          value={value}
          disabled={disabled}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      )}
    </>
  );

  return (
    <div className={`min-w-0 ${className}`}>
      {useHoverTooltip ? (
        <HoverTooltip title={label} placement={tooltipPlacement} fill>
          <span className="relative block min-w-0 w-full">{controlBody}</span>
        </HoverTooltip>
      ) : (
        <ControlWithHoverLabel label={label} labelPlacement={labelPlacement} className="relative min-w-0 w-full">
          {controlBody}
        </ControlWithHoverLabel>
      )}
    </div>
  );
}

export function CompactCheckboxField({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const icon = resolveFieldIcon({ label, iconKind: "checkbox" });
  return (
    <div className="flex items-center justify-center gap-0.5">
      <span className="shrink-0 text-[#6b7280]" aria-hidden>
        {icon}
      </span>
      <ControlWithHoverLabel label={label}>
        <input
          type="checkbox"
          aria-label={label}
          className="h-4 w-4"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
      </ControlWithHoverLabel>
    </div>
  );
}