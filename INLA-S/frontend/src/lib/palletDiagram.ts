export const PALLET_CARTONS = [10, 11, 12, 13, 14, 15, 16] as const;
export const PALLET_LAYERS = [4, 5, 6, 7] as const;
export const PALLET_WRAP_MAX = 10;

export const PALLET_WRAP_OPTIONS = Array.from({ length: PALLET_WRAP_MAX + 1 }, (_, i) => i);

export function isPalletCartonsPerLayer(value: number | null | undefined): value is (typeof PALLET_CARTONS)[number] {
  return value != null && (PALLET_CARTONS as readonly number[]).includes(value);
}

export function isPalletLayerCount(value: number | null | undefined): value is (typeof PALLET_LAYERS)[number] {
  return value != null && (PALLET_LAYERS as readonly number[]).includes(value);
}

export function isPalletWrapRounds(value: number | null | undefined): value is number {
  return value != null && Number.isInteger(value) && value >= 0 && value <= PALLET_WRAP_MAX;
}

export function palletDiagramVisible(c: number | null | undefined, l: number | null | undefined): boolean {
  return isPalletCartonsPerLayer(c) && isPalletLayerCount(l);
}

export function palletDiagramImageSrc(c: number, l: number): string {
  return `/assets/pallet/pallet_${c}_thung_${l}_lop.png`;
}

export function palletWrapCaption(wrap: number): string {
  if (wrap <= 0) return "Không quấn màng phim.";
  return `Màng phim quấn ${wrap} vòng quanh pallet.`;
}

export function palletStackTotalCaption(c: number, l: number): string {
  return `${c} × ${l} = ${c * l} thùng`;
}