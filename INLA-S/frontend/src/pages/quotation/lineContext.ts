import type { LineItem } from "../../api/quotations";
import { formatProductionVolumeWithUnit, formatQuantityWithUnit } from "../../lib/bm02QuantityUnits";

export function lineSkuCode(line: LineItem): string {
  const fg = line.fgCode?.trim();
  if (fg) return fg;
  const legacy = line.itemCode?.trim();
  return legacy ?? "";
}

export function formatLineDimensions(line: LineItem): string {
  const il = line.innerLengthMm ?? line.lengthMm;
  const iw = line.innerWidthMm ?? line.widthMm;
  const ih = line.innerHeightMm ?? line.heightMm;
  const segments: string[] = [];
  if (il != null && iw != null && ih != null) {
    segments.push(`${il}×${iw}×${ih}`);
  }
  if (
    line.outerLengthMm != null &&
    line.outerWidthMm != null &&
    line.outerHeightMm != null
  ) {
    segments.push(`phủ ${line.outerLengthMm}×${line.outerWidthMm}×${line.outerHeightMm}`);
  }
  if (!segments.length && line.lengthMm != null && line.widthMm != null && line.heightMm != null) {
    return `${line.lengthMm}×${line.widthMm}×${line.heightMm} mm`;
  }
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
