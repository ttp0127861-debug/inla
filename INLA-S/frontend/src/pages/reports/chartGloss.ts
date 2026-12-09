/**
 * Hiệu ứng bóng (glossy) cho biểu đồ báo cáo theo mẫu khách gửi: gradient cùng tông (sáng → màu gốc → đậm hơn),
 * vệt sáng mép trên và bóng đổ nhẹ cùng màu. Chỉ nhận màu CSS (thường `var(--color-chart-N)`), không có mã hex.
 */
export const glossLight = (color: string, percent = 30) => `color-mix(in srgb, ${color} ${100 - percent}%, white)`;
export const glossDark = (color: string, percent = 14) => `color-mix(in srgb, ${color} ${100 - percent}%, black)`;

/** Gradient dọc (hoặc theo `direction`) cho nền HTML: sáng ở đầu, màu gốc ở giữa, đậm ở cuối. */
export function glossBackground(color: string, direction = "180deg"): string {
  return `linear-gradient(${direction}, ${glossLight(color)} 0%, ${color} 55%, ${glossDark(color)} 100%)`;
}

/** Vệt sáng mép trên + bóng đổ mềm cùng màu. */
export function glossShadow(color: string): string {
  return `inset 0 2px 0 rgba(255, 255, 255, 0.45), 0 4px 10px color-mix(in srgb, ${color} 30%, transparent)`;
}
