/** Khớp BE `bm02LineLiterals.js` + DB CHECK migration 036. */

export const QUANTITY_UNIT_VALUES = ["/đơn hàng", "/tuần", "/tháng", "/quý"] as const;
export type QuantityUnit = (typeof QUANTITY_UNIT_VALUES)[number];

export const PRODUCTION_VOLUME_UNIT_VALUES = ["/đơn hàng", "/tháng", "/quý", "/năm"] as const;
export type ProductionVolumeUnit = (typeof PRODUCTION_VOLUME_UNIT_VALUES)[number];

export const DEFAULT_QUANTITY_UNIT: QuantityUnit = "/đơn hàng";
export const DEFAULT_PRODUCTION_VOLUME_UNIT: ProductionVolumeUnit = "/tháng";

export const QUANTITY_UNIT_OPTIONS = QUANTITY_UNIT_VALUES.map((value) => ({ value, label: value }));
export const PRODUCTION_VOLUME_UNIT_OPTIONS = PRODUCTION_VOLUME_UNIT_VALUES.map((value) => ({
  value,
  label: value,
}));

export function normalizeQuantityUnit(raw: string | null | undefined): QuantityUnit {
  const t = raw?.trim() ?? "";
  return (QUANTITY_UNIT_VALUES as readonly string[]).includes(t) ? (t as QuantityUnit) : DEFAULT_QUANTITY_UNIT;
}

export function normalizeProductionVolumeUnit(
  raw: string | null | undefined,
): ProductionVolumeUnit | "" {
  const t = raw?.trim() ?? "";
  return (PRODUCTION_VOLUME_UNIT_VALUES as readonly string[]).includes(t) ? (t as ProductionVolumeUnit) : "";
}

/** Nháp chưa nhập SL (null) → «—». */
export function formatQuantityWithUnit(quantity: number | null | undefined, unit?: string | null): string {
  if (quantity == null || !Number.isFinite(quantity)) return "—";
  const n = quantity.toLocaleString("vi-VN");
  const u = normalizeQuantityUnit(unit ?? "");
  return `${n} ${u}`;
}

export function formatProductionVolumeWithUnit(
  volume: number | null | undefined,
  unit?: string | null,
): string {
  if (volume == null || !Number.isFinite(volume)) return "—";
  const u = normalizeProductionVolumeUnit(unit);
  if (!u) return "—";
  return `${volume.toLocaleString("vi-VN")} ${u}`;
}