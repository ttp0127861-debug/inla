/** Thang chung cho thanh SLA (RPT-03): giá trị lớn nhất (thực tế hoặc định mức) + 10% khoảng trống; tối thiểu 1 giờ. */
export function slaScaleMax(values: (number | null)[]): number {
  return Math.max(1, ...values.map((value) => value ?? 0)) * 1.1;
}

const HOUR_STEPS = [1, 2, 3, 4, 6, 12, 24, 48, 72, 168, 336, 720];

/** Mốc trục giờ: bước «tròn giờ» nhỏ nhất cho tối đa 6 khoảng, từ 0 đến không quá thang. */
export function slaAxisTicks(scaleMax: number): number[] {
  const step = HOUR_STEPS.find((candidate) => scaleMax / candidate <= 6) ?? Math.ceil(scaleMax / 6);
  const ticks: number[] = [];
  for (let tick = 0; tick <= scaleMax; tick += step) ticks.push(tick);
  return ticks;
}
