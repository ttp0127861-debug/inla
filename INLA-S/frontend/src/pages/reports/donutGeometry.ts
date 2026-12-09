export type DonutSegment = {
  label: string;
  value: number;
  /** Màu của khúc (CSS, thường `var(--color-chart-N)`), dùng cho khúc, chấm và thanh chú giải. */
  color: string;
  /** Màu nền nhạt cho nhãn và rãnh thanh chú giải. */
  softColor: string;
};

export const DONUT_SIZE = 232;
export const DONUT_CENTER = DONUT_SIZE / 2;
export const DONUT_RADIUS = 84;
export const DONUT_STROKE = 30;
/** Khe trắng mảnh giữa các khúc (px dọc vòng). */
export const DONUT_GAP = 3;
export const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

/** Vị trí nét vẽ của từng khúc: đầu phẳng, cách nhau một khe trắng mảnh; một khúc duy nhất thì vẽ kín vòng. */
export function donutArcs(segments: DonutSegment[]): { dash: number; offset: number }[] {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return segments.map(() => ({ dash: 0, offset: 0 }));
  const visible = segments.filter((item) => item.value > 0).length;
  let before = 0;
  return segments.map((segment) => {
    const length = (segment.value / total) * DONUT_CIRCUMFERENCE;
    const start = before;
    before += length;
    if (segment.value <= 0) return { dash: 0, offset: 0 };
    if (visible === 1) return { dash: DONUT_CIRCUMFERENCE, offset: 0 };
    return { dash: Math.max(length - DONUT_GAP, 0.01), offset: -(start + DONUT_GAP / 2) };
  });
}
