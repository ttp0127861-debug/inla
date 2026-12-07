import type { ComponentProps, ReactNode } from "react";
import { ControlWithHoverLabel, PrintOnlyFieldLabel } from "./formControlChrome";
import type { FieldIconKind } from "./fieldIcons";
import { resolveFieldIcon } from "./fieldIcons";
import { Field } from "./Field";
import { SkeletonBar } from "./Skeleton";

export type ViewOnlyFieldProps = {
  label: string;
  value?: string;
  icon?: ReactNode;
  iconKind?: FieldIconKind;
  as?: "input" | "textarea" | "select";
  rows?: number;
  alignWithControl?: boolean;
  trailing?: ReactNode;
  labelOnHover?: boolean;
  showStaticLabel?: boolean;
  /** `data-testid` của phần chữ hiển thị (SIT); không truyền thì DOM không đổi. */
  testId?: string;
};

/** Read-only display: icon + value, label on hover/focus (customer detail pattern). */
/** Read-only field chrome with shimmer on the value only (labels/icons stay static). */
export function ViewOnlyFieldValueLoading({
  label,
  icon,
  iconKind,
}: Pick<ViewOnlyFieldProps, "label" | "icon" | "iconKind">) {
  const resolvedIcon = resolveFieldIcon({ icon, iconKind, label });
  return (
    <div className="form-field w-full">
      <PrintOnlyFieldLabel label={label} />
      <ControlWithHoverLabel label={label}>
        <span className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#6b7280]" aria-hidden>
            {resolvedIcon}
          </span>
          <SkeletonBar preset="barWide" className="h-4 min-w-0 flex-1 max-w-none" />
        </span>
      </ControlWithHoverLabel>
    </div>
  );
}

export function ViewOnlyField({
  label,
  value = "",
  icon,
  iconKind,
  as,
  rows,
  alignWithControl,
  trailing,
  labelOnHover = true,
  showStaticLabel = false,
  testId,
}: ViewOnlyFieldProps) {
  return (
    <Field
      testId={testId}
      label={label}
      value={value}
      icon={icon}
      iconKind={iconKind}
      as={as}
      rows={rows}
      readOnly
      labelOnHover={labelOnHover}
      showStaticLabel={showStaticLabel}
      alignWithControl={alignWithControl}
      trailing={trailing}
    />
  );
}

type EditableOrViewFieldProps = Omit<ComponentProps<typeof Field>, "readOnly" | "disabled"> & {
  viewOnly?: boolean;
  /** Dữ liệu chưa tải: shimmer thay giá trị (nhãn + icon giữ nguyên), không có ô nhập; `testId` gắn vào khung bọc. */
  loading?: boolean;
};

/** Editable `Field` (label on hover) or `ViewOnlyField` when `viewOnly` — avoids grey disabled inputs on read-only tabs. */
export function EditableOrViewField({ viewOnly, loading = false, value, ...rest }: EditableOrViewFieldProps) {
  if (loading) {
    return (
      <div className="min-w-0 w-full" data-testid={rest.testId} aria-busy>
        <ViewOnlyFieldValueLoading label={rest.label} icon={rest.icon} iconKind={rest.iconKind} />
      </div>
    );
  }
  if (viewOnly) {
    return (
      <ViewOnlyField
        label={rest.label}
        value={value ?? ""}
        icon={rest.icon}
        iconKind={rest.iconKind}
        as={rest.as}
        rows={rest.rows}
        trailing={rest.trailing}
        labelOnHover={rest.labelOnHover}
        showStaticLabel={rest.showStaticLabel}
        alignWithControl={rest.alignWithControl}
        testId={rest.testId}
      />
    );
  }
  return <Field {...rest} value={value} labelOnHover={rest.labelOnHover ?? true} />;
}
