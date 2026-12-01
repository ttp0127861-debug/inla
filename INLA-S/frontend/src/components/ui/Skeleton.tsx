import type { ReactNode } from "react";
import { resolveFieldIcon, type FieldIconKind } from "./fieldIcons";

export type SkeletonPreset = "bar" | "barWide" | "barNarrow" | "pill" | "avatarRow" | "link" | "actions" | "icon";

const presetSize: Record<SkeletonPreset, string> = {
  bar: "h-4 w-24 max-w-full",
  barWide: "h-4 w-40 max-w-full",
  barNarrow: "h-4 w-16 max-w-full",
  pill: "h-[26px] w-20 rounded-[4px]",
  link: "h-4 w-28 max-w-full",
  actions: "h-8 w-28 max-w-full",
  icon: "h-8 w-8 rounded-[4px]",
  avatarRow: "h-8 w-44 max-w-full",
};

export function SkeletonBar({ preset = "bar", className = "" }: { preset?: SkeletonPreset; className?: string }) {
  return <span className={`skeleton-shimmer block rounded-[4px] ${presetSize[preset]} ${className}`} aria-hidden />;
}

export function AvatarRowSkeleton() {
  return (
    <span className="flex items-center gap-2" aria-hidden>
      <span className="skeleton-shimmer h-8 w-8 shrink-0 rounded-full" />
      <span className="skeleton-shimmer h-4 w-32 max-w-full rounded-[4px]" />
    </span>
  );
}

export function ActionsSkeleton() {
  return (
    <span className="flex gap-1" aria-hidden>
      <SkeletonBar preset="icon" />
      <SkeletonBar preset="icon" />
      <SkeletonBar preset="icon" />
    </span>
  );
}

/** Icon cạnh thanh shimmer — cùng hàng chữ của field chỉ xem, không khung ô nhập. */
export function StaticIconValueSkeleton({
  iconKind,
  label = "",
  multiline = false,
  className = "",
}: {
  iconKind: FieldIconKind;
  label?: string;
  multiline?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex min-w-0 w-full gap-2 ${multiline ? "items-start" : "items-center"} ${className}`}
    >
      <span className={`shrink-0 text-[#6b7280] ${multiline ? "mt-0.5" : ""}`} aria-hidden>
        {resolveFieldIcon({ iconKind, label })}
      </span>
      {multiline ? (
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <SkeletonBar preset="barWide" className="h-3 w-full max-w-none" />
          <SkeletonBar preset="barWide" className="h-3 w-[85%] max-w-none" />
        </span>
      ) : (
        <SkeletonBar preset="barWide" className="h-4 min-w-0 flex-1 max-w-none" />
      )}
    </div>
  );
}

export type LoadingFieldSpec = FieldIconKind | { iconKind: FieldIconKind; multiline?: boolean };

export function LoadingFieldGrid({
  fields,
  columns = 2,
  className = "",
}: {
  fields: readonly LoadingFieldSpec[];
  columns?: 1 | 2;
  className?: string;
}) {
  const items = fields.map((field) => (typeof field === "string" ? { iconKind: field } : field));
  return (
    <div className={`form-grid ${columns === 2 ? "form-grid--2" : ""} ${className}`.trim()}>
      {items.map((field, index) => (
        <StaticIconValueSkeleton
          key={`${field.iconKind}-${index}`}
          iconKind={field.iconKind}
          multiline={field.multiline}
        />
      ))}
    </div>
  );
}

export function LoadingSection({
  title,
  children,
  titleAs = "h2",
  className = "",
}: {
  title?: string;
  children: ReactNode;
  titleAs?: "h2" | "h3";
  className?: string;
}) {
  const TitleTag = titleAs;
  return (
    <section className={className} aria-busy="true">
      {title ? (
        <TitleTag className="mb-4 text-base font-semibold text-[var(--color-text-strong)]">{title}</TitleTag>
      ) : null}
      {children}
    </section>
  );
}

export function skeletonCell(preset: SkeletonPreset) {
  if (preset === "avatarRow") return <AvatarRowSkeleton />;
  if (preset === "actions") return <ActionsSkeleton />;
  return <SkeletonBar preset={preset} />;
}

export const FILTER_EMPTY_HINT = "Thử đổi bộ lọc hoặc đặt lại";
