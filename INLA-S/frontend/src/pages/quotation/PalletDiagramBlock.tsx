import { useState } from "react";
import { Field } from "../../components/ui/Field";
import { qaRndFakeLinkLabelClass } from "./quoteQaShared";
import {
  PALLET_CARTONS,
  PALLET_LAYERS,
  PALLET_WRAP_OPTIONS,
  palletDiagramImageSrc,
  palletDiagramVisible,
  palletStackTotalCaption,
  palletWrapCaption,
} from "../../lib/palletDiagram";

type PalletDiagramBlockProps = {
  /** Dòng báo giá, chỉ dùng cho `data-testid` (SIT): `rnd-field-{key}-{n}`. */
  lineNumber?: number;
  cartonsPerLayer: number | null;
  palletLayers: number | null;
  palletWrapRounds: number;
  disabled?: boolean;
  onPatch: (patch: {
    palletCartonsPerLayer?: number | null;
    palletLayers?: number | null;
    palletWrapRounds?: number;
  }) => void;
};

function formatSelectValue(n: number | null): string {
  return n != null ? String(n) : "";
}

export function PalletDiagramBlock({
  lineNumber,
  cartonsPerLayer,
  palletLayers,
  palletWrapRounds,
  disabled,
  onPatch,
}: PalletDiagramBlockProps) {
  // Lỗi ảnh gắn với cặp (số thùng/lớp, số lớp); đổi cặp thì thử tải lại ảnh.
  const imgKey = `${cartonsPerLayer ?? ""}x${palletLayers ?? ""}`;
  const [failedImgKey, setFailedImgKey] = useState<string | null>(null);
  const imgError = failedImgKey === imgKey;
  const showDiagram = palletDiagramVisible(cartonsPerLayer, palletLayers);
  const wrapCaption = palletWrapCaption(palletWrapRounds);
  const tid = (key: string) => (lineNumber != null ? `rnd-field-${key}-${lineNumber}` : undefined);

  return (
    <div className="form-stack border-t border-[var(--color-border)] pt-4 mt-2">
      <p className={qaRndFakeLinkLabelClass}>Xếp pallet</p>
      {disabled ? (
        <div className="form-grid form-grid--tight md:grid-cols-3">
          <p className="text-sm text-[var(--color-text-body)]">
            <span className="text-[var(--color-text-muted)]">Số thùng/lớp: </span>
            <span data-testid={tid("palletCartonsPerLayer")}>
              {cartonsPerLayer != null ? `${cartonsPerLayer} thùng/lớp` : "—"}
            </span>
          </p>
          <p className="text-sm text-[var(--color-text-body)]">
            <span className="text-[var(--color-text-muted)]">Số lớp: </span>
            <span data-testid={tid("palletLayers")}>{palletLayers != null ? `${palletLayers} lớp` : "—"}</span>
          </p>
          <p className="text-sm text-[var(--color-text-body)]">
            <span className="text-[var(--color-text-muted)]">Số vòng màng phim: </span>
            <span data-testid={tid("palletWrapRounds")}>{palletWrapRounds}</span>
          </p>
        </div>
      ) : (
        <div className="form-grid form-grid--tight md:grid-cols-3">
          <Field
            label="Số thùng/lớp"
            testId={tid("palletCartonsPerLayer")}
            required
            requiredInside
            as="select"
            allowEmpty
            value={formatSelectValue(cartonsPerLayer)}
            options={PALLET_CARTONS.map((n) => ({ value: String(n), label: `${n} thùng/lớp` }))}
            onChange={(value) =>
              onPatch({ palletCartonsPerLayer: value === "" ? null : Number(value) })
            }
          />
          <Field
            label="Số lớp"
            testId={tid("palletLayers")}
            required
            requiredInside
            as="select"
            allowEmpty
            value={formatSelectValue(palletLayers)}
            options={PALLET_LAYERS.map((n) => ({ value: String(n), label: `${n} lớp` }))}
            onChange={(value) => onPatch({ palletLayers: value === "" ? null : Number(value) })}
          />
          <Field
            label="Số vòng màng phim"
            testId={tid("palletWrapRounds")}
            as="select"
            value={String(palletWrapRounds)}
            options={PALLET_WRAP_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(value) => onPatch({ palletWrapRounds: Number(value) })}
          />
        </div>
      )}

      <p className="text-sm text-[var(--color-text-body)]">{wrapCaption}</p>

      {showDiagram && cartonsPerLayer != null && palletLayers != null ? (
        <div className="form-stack items-start">
          <p className="text-sm font-medium text-[var(--color-text-strong)]">
            {palletStackTotalCaption(cartonsPerLayer, palletLayers)}
          </p>
          {!imgError ? (
            <img
              key={`${cartonsPerLayer}-${palletLayers}`}
              src={palletDiagramImageSrc(cartonsPerLayer, palletLayers)}
              alt="Sơ đồ xếp pallet"
              className="max-h-64 w-full max-w-2xl rounded border border-[var(--color-border)] bg-white object-contain"
              onError={() => setFailedImgKey(imgKey)}
            />
          ) : import.meta.env.DEV ? (
            <p className="text-sm text-amber-800">
              Thiếu file ảnh pallet_{cartonsPerLayer}_thung_{palletLayers}_lop.png
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}