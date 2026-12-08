export type DonutSegment = {
  label: string;
  value: number;
  /** Màu đậm của khúc (màu chữ badge), dùng cho cuối dải màu, chấm và thanh chú giải. */
  color: string;
  /** Màu sáng ở đầu dải màu của khúc. */
  lightColor: string;
  /** Màu nền nhạt (nền badge) cho nhãn và rãnh thanh chú giải. */
  softColor: string;
};

export const DONUT_SIZE = 232;
export const DONUT_CENTER = DONUT_SIZE / 2;
export const DONUT_RADIUS = 84;
export const DONUT_STROKE = 30;
export const DONUT_GAP = 8;
export const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

/** Vị trí nét vẽ của từng khúc: khúc bo tròn đầu, cách nhau một khe; một khúc duy nhất thì vẽ kín vòng. */
export function donutArcs(segments: DonutSegment[]): { dash: number; offset: number; round: boolean }[] {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return segments.map(() => ({ dash: 0, offset: 0, round: false }));
  const visible = segments.filter((item) => item.value > 0).length;
  let before = 0;
  return segments.map((segment) => {
    const length = (segment.value / total) * DONUT_CIRCUMFERENCE;
    const start = before;
    before += length;
    if (segment.value <= 0) return { dash: 0, offset: 0, round: false };
    if (visible === 1) return { dash: DONUT_CIRCUMFERENCE, offset: 0, round: false };
    const inset = (DONUT_GAP + DONUT_STROKE) / 2;
    return { dash: Math.max(length - DONUT_GAP - DONUT_STROKE, 0.01), offset: -(start + inset), round: true };
  });
}
