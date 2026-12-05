import type { LineItem } from "../../api/quotations";
import { lineDimensionParts } from "../../lib/bm02LineItems";
import { formatProductionVolumeWithUnit, formatQuantityWithUnit } from "../../lib/bm02QuantityUnits";

export function lineSkuCode(line: LineItem): string {
  const fg = line.fgCode?.trim();
  if (fg) return fg;
  const legacy = line.itemCode?.trim();
  return legacy ?? "";
}

export function formatLineDimensions(line: LineItem): string {
  const { inner, outer } = lineDimensionParts(line);
  const segments: string[] = [];
  if (inner) segments.push(inner);
  if (outer) segments.push(`phủ ${outer}`);
  return segments.length ? `${segments.join(" · ")} mm` : "— mm";
}

export function lineContextSubtitle(line: LineItem): string {
  const dims = formatLineDimensions(line);
  const qty = formatQuantityWithUnit(line.quantity, line.quantityUnit);
  const prod = formatProductionVolumeWithUnit(line.productionVolume, line.productionVolumeUnit);
  const prodText = prod !== "—" ? ` · SX ${prod}` : "";
  const layer = line.layerCount != null ? ` · ${line.layerCount} lớp` : "";
  return `${dims} · SL ${qty}${prodText}${layer}`;
}

export function lineContextTitle(line: LineItem): string {
  const name = line.itemName?.trim() || "—";
  const code = lineSkuCode(line);
  return code ? `${code}: ${name}` : name;
}
