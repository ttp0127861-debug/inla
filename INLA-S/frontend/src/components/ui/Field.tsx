import type { ReactNode } from "react";
import { ControlWithHoverLabel, PrintOnlyFieldLabel } from "./formControlChrome";
import { type FieldIconKind, resolveFieldIcon } from "./fieldIcons";

type FieldOption = string | { value: string; label: string };

type FieldProps = {
  label: string;
  required?: boolean;
  placeholder?: string;
  value?: string;
  error?: string;
  readOnly?: boolean;
  disabled?: boolean;
  type?: string;
  /** Bàn phím ảo trên mobile (`inputMode` của `<input>`), vd. `numeric` cho ô chỉ nhận số. */
  inputMode?: "text" | "numeric" | "decimal";
  name?: string;
  autoComplete?: string;
  as?: "input" | "textarea" | "select";
  rows?: number;
  options?: FieldOption[];
  icon?: ReactNode;
  iconKind?: FieldIconKind;
  /** Show label only on hover/focus of the control. Default true. */
  labelOnHover?: boolean;
  /** Force a visible label above the control (e.g. design previews). */
  showStaticLabel?: boolean;
  /** Red asterisk inside the control, right-aligned. Hidden once the value is non-blank. */
  requiredInside?: boolean;
  /** Stretch a textarea to the height of its grid cell. */
  stretch?: boolean;
  /** Read-only: match `--form-control-h` and vertical centering beside editable controls. */
  alignWithControl?: boolean;
  /** Allow clearing select to empty value (filters). */
  allowEmpty?: boolean;
  trailing?: ReactNode;
  /** `data-testid` của ô nhập; khi `readOnly` gắn vào phần chữ hiển thị (SIT). */
  testId?: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
};

function optionOf(option: FieldOption): { value: string; label: string } {
  return typeof option === "string" ? { value: option, label: option } : option;
}

const ICON_INSET = "pl-9";

const iconInFieldClass = (as: FieldProps["as"]) =>
  as === "textarea"
    ? "pointer-events-none absolute left-0 top-2.5 z-[2] flex w-9 justify-center text-[#6b7280]"
    : "pointer-events-none absolute inset-y-0 left-0 z-[2] flex w-9 items-center justify-center text-[#6b7280]";

export function Field({
  label,
  required,
  placeholder,
  value,
  error,
  readOnly,
  disabled,
  type = "text",
  inputMode,
  name,
  autoComplete,
  as = "input",
  rows,
  options = [],
  icon,
  iconKind,
  labelOnHover = true,
  showStaticLabel = false,
  requiredInside = false,
  stretch = false,
  alignWithControl = false,
  allowEmpty = false,
  trailing,
  testId,
  onChange,
  onBlur,
}: FieldProps) {
  const effectiveLabelOnHover = labelOnHover ?? true;
  const effectiveShowStaticLabel = showStaticLabel ?? false;
  const hoverLabel = effectiveLabelOnHover && !effectiveShowStaticLabel;
  const resolvedIcon = resolveFieldIcon({ icon, iconKind, label, type, as });

  if (readOnly) {
    const raw = value ?? "";
    const optionLabel =
      as === "select"
        ? options.map(optionOf).find((option) => option.value === raw)?.label
        : undefined;
    const text = (optionLabel ?? raw).trim() || "—";
    const multiline = as === "textarea" || (rows != null && rows > 1);
    const textareaParagraphs = multiline && /\r?\n/.test(text);
    const rowAlign =
      multiline && !textareaParagraphs ? "items-center" : multiline ? "items-start" : "items-center";
    const iconNudge = textareaParagraphs ? "mt-0.5" : "";
    return (
      <div className={`form-field w-full ${stretch ? "h-full min-h-0 flex-1" : ""}`}>
        {hoverLabel ? <PrintOnlyFieldLabel label={label} /> : null}
        {effectiveShowStaticLabel && !hoverLabel ? (
          <span className="text-sm leading-5 font-semibold text-[var(--color-text-body)]">
            {label}
          </span>
        ) : null}
        {(() => {
          const valueRow = (
            <span className={`relative flex min-w-0 w-full gap-2 ${rowAlign}`}>
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280] ${iconNudge}`}
                aria-hidden
              >
                {resolvedIcon}
              </span>
              <span
                data-testid={testId}
                className={`min-w-0 flex-1 break-words text-[#111827] ${
                  multiline
                    ? `text-base font-medium whitespace-pre-wrap ${textareaParagraphs ? "" : "leading-5"}`
                    : alignWithControl
                      ? "text-sm font-medium leading-[21px]"
                      : "text-base font-medium leading-5"
                }`}
              >
                {text}
              </span>
              {trailing ? <span className="absolute right-0 top-1/2 -translate-y-1/2 print-hide">{trailing}</span> : null}
            </span>
          );
          if (!hoverLabel) {
            return (
              <span
                className={
                  alignWithControl && !multiline ? "flex min-h-[var(--form-control-h)] w-full items-center" : "block w-full"
                }
                aria-label={label}
              >
                {valueRow}
              </span>
            );
          }
          return (
            <ControlWithHoverLabel
              label={label}
              stretch={stretch}
              className={
                alignWithControl && !multiline ? "flex min-h-[var(--form-control-h)] w-full items-center" : ""
              }
            >
              {valueRow}
            </ControlWithHoverLabel>
          );
        })()}
      </div>
    );
  }

  const control = [
    "w-full rounded-[4px] border-[1.05px] bg-white px-3 text-sm leading-[21px] text-[#111827] outline-none",
    "placeholder:text-[#9ca3af] transition-[border-color,box-shadow,background-color] duration-150",
    "hover:border-[#9ca3af]",
    "focus:border-[var(--color-action-primary)] focus:shadow-[0_0_0_3px_var(--color-input-ring)]",
    "disabled:cursor-not-allowed disabled:border-[#e5e7eb] disabled:bg-[#f9fafb] disabled:text-[#6b7280] disabled:hover:border-[#e5e7eb]",
  ].join(" ");
  const border = error
    ? "border-[var(--color-semantic-error)] hover:border-[var(--color-semantic-error)] focus:border-[var(--color-semantic-error)] focus:shadow-[0_0_0_3px_rgba(239,68,68,0.2)]"
    : "border-[#d1d5db]";

  const blank = (value ?? "").trim() === "";
  const showAsterisk = Boolean(required && requiredInside && blank);
  const shared = {
    name,
    disabled,
    placeholder,
    autoComplete,
    "data-testid": testId,
    "aria-label": hoverLabel ? label : undefined,
    "aria-required": required || undefined,
    "aria-invalid": error ? true : undefined,
    ...(onChange
      ? {
          value: value ?? "",
          onChange: (event: { target: { value: string } }) => onChange(event.target.value),
          onBlur,
        }
      : { defaultValue: as === "select" ? (value ?? "") : value }),
  };

  const padRight =
    trailing && as === "select"
      ? showAsterisk
        ? "pr-[4.75rem]"
        : "pr-12"
      : showAsterisk
        ? "pr-7"
        : "";
  const padLeft = ICON_INSET;
  const textareaRows = rows ?? 1;
  const multiLine = stretch || (rows != null && rows > 1);
  const input = as === "textarea" ? (
    <textarea
      {...shared}
      rows={textareaRows}
      className={`${control} ${padLeft} ${padRight} ${
        stretch
          ? "h-full min-h-0 flex-1 resize-none py-1.5"
          : multiLine
            ? `min-h-[var(--form-control-h)] resize-y py-2 ${rows ? "h-auto" : ""}`
            : "h-[var(--form-control-h)] min-h-[var(--form-control-h)] resize-none overflow-y-auto py-2"
      } ${border}`}
    />
  ) : as === "select" ? (
    <select
      {...shared}
      className={`${control} ${padLeft} h-[var(--form-control-h)] ${padRight} ${border}`}
    >
      <option value="" disabled={!allowEmpty}>
        {placeholder ?? "Chọn"}
      </option>
      {options.map((option) => {
        const choice = optionOf(option);
        return (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        );
      })}
    </select>
  ) : (
    <input
      type={type}
      inputMode={inputMode}
      {...shared}
      className={`${control} ${padLeft} h-[var(--form-control-h)] ${padRight} ${border} ${trailing ? "pr-11" : ""}`}
    />
  );

  const inner = (
    <span
      className={`relative isolate min-w-0 w-full ${stretch ? "flex h-full min-h-0 flex-1" : "block"} ${
        as !== "textarea" ? "min-h-[var(--form-control-h)]" : ""
      }`}
    >
      <span className={iconInFieldClass(as)} aria-hidden>
        {resolvedIcon}
      </span>
      {input}
      {showAsterisk ? (
        <span
          className={`pointer-events-none absolute font-semibold text-[var(--color-semantic-error)] ${
            trailing && (as === "input" || as === "select") ? "right-11" : "right-2.5"
          } ${as === "textarea" ? "top-2" : "top-1/2 -translate-y-1/2"}`}
          aria-hidden
        >
          *
        </span>
      ) : null}
      {trailing && (as === "input" || as === "select") ? (
        <span
          className="absolute inset-y-0 right-0 z-[3] flex w-10 items-center justify-center"
          onMouseDown={(event) => event.preventDefault()}
        >
          {trailing}
        </span>
      ) : null}
    </span>
  );

  const controlBox =
    hoverLabel || showAsterisk || (trailing && (as === "input" || as === "select")) ? (
      hoverLabel ? (
        <ControlWithHoverLabel label={label} stretch={stretch} className="w-full">
          {inner}
        </ControlWithHoverLabel>
      ) : (
        inner
      )
    ) : (
      inner
    );

  return (
    <label className={`form-field w-full ${stretch ? "h-full min-h-0 flex-1" : ""}`}>
      {hoverLabel ? <PrintOnlyFieldLabel label={label} /> : null}
      {!hoverLabel ? (
        <span className="text-sm leading-5 font-semibold text-[var(--color-text-body)]">
          {label}{" "}
          {required && !requiredInside ? <span className="text-[var(--color-semantic-error)]">(*)</span> : null}
        </span>
      ) : null}
      <span className={`block min-w-0 w-full ${stretch ? "h-full min-h-0 flex-1" : ""}`}>{controlBox}</span>
      {error ? <span className="text-xs text-[var(--color-semantic-error)]">{error}</span> : null}
    </label>
  );
}