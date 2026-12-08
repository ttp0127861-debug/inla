/** Tiêu đề cột bảng SKU tab Tổng hợp (QUO-08) — dùng chung cho bảng thật và bảng đang tải (chữ tĩnh, không shimmer). */
export const CONSOLIDATION_COLUMN_HEADERS = {
  name: "Tên SP",
  customer: "Khách hàng",
  flute: "Sóng",
  dims: "D×R×C phủ bì (mm)",
  qty: "Qty",
  plateCost: "Chi phí bản in (VNĐ)",
  dieCost: "Chi phí khuôn bế (VNĐ)",
  price: "Price (VNĐ) *",
} as const;

/** Cột icon «−» / «+»: không hiện tiêu đề (chỉ cho trình đọc màn hình), rộng vừa một icon. */
export const CONSOLIDATION_ACTIONS_HEADER = "Từ chối";
export const CONSOLIDATION_ACTIONS_WIDTH = "2.75rem";
export const CONSOLIDATION_REJECT_REASON_HEADER = "Lý do từ chối *";
export const CONSOLIDATION_PRICE_OR_REASON_HEADER = "Price (VNĐ) / Lý do từ chối *";

/** Tiêu đề cột Price theo SKU đang từ chối: không SKU nào → Price; tất cả → Lý do từ chối; lẫn lộn → cả hai. */
export function consolidationPriceHeader(rejected: boolean[]): string {
  const count = rejected.filter(Boolean).length;
  if (count === 0) return CONSOLIDATION_COLUMN_HEADERS.price;
  if (count === rejected.length) return CONSOLIDATION_REJECT_REASON_HEADER;
  return CONSOLIDATION_PRICE_OR_REASON_HEADER;
}
