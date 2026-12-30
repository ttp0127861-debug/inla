import type { SlaHistoryState, SlaTaskType } from "../api/slaConfig";
import { roleDisplayLabel } from "./roleLabels";

/** Nhãn, thông báo (SLA spec §9.4) và kiểm dữ liệu của màn cấu hình SLA (ADM-06..08). */

export const SLA_TASK_LABEL: Record<SlaTaskType, string> = {
  qa_rnd_review: "QA / R&D đánh giá",
  executor_consolidation: "Tổng hợp báo giá",
};

export const SLA_TASK_ROLES: Record<SlaTaskType, string> = {
  qa_rnd_review: "QA, R&D",
  executor_consolidation: roleDisplayLabel("EXECUTOR"),
};

export const HISTORY_STATE_LABEL: Record<SlaHistoryState, string> = {
  active: "Đang áp dụng",
  scheduled: "Đã lên lịch",
  superseded: "Đã thay thế",
};

/** Thông báo theo SLA spec §9.4. */
export const SLA_MESSAGES = {
  durationRequired: "Vui lòng nhập thời lượng SLA.",
  durationPositive: "Thời lượng SLA phải lớn hơn 0 giờ.",
  durationFormat: "Thời lượng SLA là số giờ, tối đa 2 chữ số thập phân.",
  durationMax: "Thời lượng SLA tối đa 8760 giờ.",
  effectiveRequired: "Vui lòng chọn thời điểm hiệu lực.",
  effectivePast: "Thời điểm hiệu lực phải ở tương lai.",
  effectiveTooFar: "Thời điểm hiệu lực tối đa 1 năm kể từ hôm nay.",
  effectNote: "Cấu hình mới chỉ áp dụng cho công việc được tạo sau thời điểm hiệu lực; công việc đang chạy giữ thời hạn cũ.",
} as const;

const MAX_HOURS = 8760;
const MAX_SCHEDULE_MS = 366 * 24 * 60 * 60 * 1000;

export function formatHours(hours: number): string {
  return hours.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Ô nhập giờ: nhận «2,5» hoặc «2.5». Trả số hoặc thông báo lỗi. */
export function parseHoursInput(raw: string): number | string {
  const text = raw.trim().replace(",", ".");
  if (!text) return SLA_MESSAGES.durationRequired;
  if (!/^-?\d+(\.\d+)?$/.test(text)) return SLA_MESSAGES.durationFormat;
  const value = Number(text);
  if (value <= 0) return SLA_MESSAGES.durationPositive;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return SLA_MESSAGES.durationFormat;
  if (value > MAX_HOURS) return SLA_MESSAGES.durationMax;
  return value;
}

/** Ô `datetime-local` (giờ máy người dùng) → ISO có múi giờ, hoặc thông báo lỗi. */
export function parseEffectiveInput(raw: string, now = new Date()): string | { error: string } {
  if (!raw) return { error: SLA_MESSAGES.effectiveRequired };
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return { error: SLA_MESSAGES.effectiveRequired };
  if (at.getTime() <= now.getTime()) return { error: SLA_MESSAGES.effectivePast };
  if (at.getTime() > now.getTime() + MAX_SCHEDULE_MS) return { error: SLA_MESSAGES.effectiveTooFar };
  return at.toISOString();
}
