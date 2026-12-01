import type { LineItem } from "../../api/quotations";
import {
  formatProductionVolumeWithUnit,
  formatQuantityWithUnit,
} from "../../lib/bm02QuantityUnits";

function lineSkuCode(line: LineItem): string {
  const fg = line.fgCode?.trim();
  if (fg) return fg;
  const legacy = line.itemCode?.trim();
  return legacy ?? "";
}

function formatLineDimensions(line: LineItem): string {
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

export function LineContextHeading({
  line,
  compact = false,
  /** Subtitle xuống dòng — dùng accordion QA/R&D, tránh một nút legend quá rộng. */
  subtitleStacked = false,
}: {
  line: LineItem;
  compact?: boolean;
  subtitleStacked?: boolean;
}) {
  const subtitle = lineContextSubtitle(line);
  if (subtitleStacked) {
    return (
      <div className={`${compact ? "mb-0" : "mb-3"} min-w-0 flex-1`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-[var(--color-text-strong)]">{lineContextTitle(line)}</h3>
          <span className="rounded border border-[var(--color-border)] bg-[#f9fafb] px-2 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
            {line.fluteType || "—"}
          </span>
        </div>
        <p className="mt-1 text-xs leading-snug text-[var(--color-text-muted)]">{subtitle}</p>
      </div>
    );
  }
  return (
    <div className={`${compact ? "mb-0" : "mb-3"} flex flex-wrap items-center gap-2`}>
      <h3 className="text-base font-semibold text-[var(--color-text-strong)]">{lineContextTitle(line)}</h3>
      <span className="rounded border border-[var(--color-border)] bg-[#f9fafb] px-2 py-0.5 text-xs font-medium text-[var(--color-text-muted)]">
        {line.fluteType || "—"}
      </span>
      <span className="text-sm text-[var(--color-text-muted)]">{subtitle}</span>
    </div>
  );
}

export function LineItemsSummaryTable({ lines }: { lines: LineItem[] }) {
  return (
    <div className="mb-6 max-h-[min(40vh,280px)] overflow-auto rounded border border-[var(--color-border)]">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-[#faf7f4] text-xs font-semibold text-[var(--color-text-muted)] shadow-[0_1px_0_0_var(--color-border)]">
          <tr>
            <th className="border-b px-3 py-2">#</th>
            <th className="border-b px-3 py-2">FGCODE</th>
            <th className="border-b px-3 py-2">Tên SP</th>
            <th className="border-b px-3 py-2">Sóng</th>
            <th className="border-b px-3 py-2">Lớp</th>
            <th className="border-b px-3 py-2">D/R/C (mm)</th>
            <th className="border-b px-3 py-2">SL</th>
            <th className="border-b px-3 py-2">Sản lượng</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((row) => (
            <tr key={row.lineNumber} className="border-b border-[var(--color-border)]">
              <td className="px-3 py-2 font-medium">{row.lineNumber}</td>
              <td className="px-3 py-2 text-[var(--color-text-muted)]">{lineSkuCode(row) || "—"}</td>
              <td className="px-3 py-2">{row.itemName}</td>
              <td className="px-3 py-2">{row.fluteType}</td>
              <td className="px-3 py-2 tabular-nums">{row.layerCount ?? "—"}</td>
              <td className="px-3 py-2 tabular-nums">{formatLineDimensions(row).replace(" mm", "")}</td>
              <td className="px-3 py-2 tabular-nums text-xs">{formatQuantityWithUnit(row.quantity, row.quantityUnit)}</td>
              <td className="px-3 py-2 tabular-nums text-xs">
                {formatProductionVolumeWithUnit(row.productionVolume, row.productionVolumeUnit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
