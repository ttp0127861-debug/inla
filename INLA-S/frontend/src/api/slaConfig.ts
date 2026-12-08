import { apiJsonRequest, HttpRequestError } from "./http";

/** Hợp đồng: `backend/configuration/openapi.yaml` — `/sla-configurations` (ADMIN, ADM-06..08). */
export type SlaTaskType = "qa_rnd_review" | "executor_consolidation";

export const SLA_TASK_TYPES: SlaTaskType[] = ["qa_rnd_review", "executor_consolidation"];

export type SlaConfigurationVersion = {
  id: number;
  taskType: SlaTaskType;
  newHours: number;
  resubmitHours: number;
  effectiveFrom: string;
  createdBy: string;
  createdAt: string;
};

export type SlaConfigurationItem = {
  taskType: SlaTaskType;
  current: SlaConfigurationVersion | null;
  scheduled: SlaConfigurationVersion[];
};

export type SlaConfigurationListResponse = {
  warningThresholdPercent: number;
  items: SlaConfigurationItem[];
};

export type SlaConfigurationCreateRequest = {
  taskType: SlaTaskType;
  newHours: number;
  resubmitHours: number;
  /** ISO 8601 có múi giờ; bỏ trống = hiệu lực ngay khi lưu. */
  effectiveFrom?: string | null;
};

export type SlaHistoryState = "active" | "scheduled" | "superseded";

export type SlaConfigurationHistoryItem = SlaConfigurationVersion & {
  state: SlaHistoryState;
  previous: { newHours: number; resubmitHours: number } | null;
};

export type SlaConfigurationHistoryResponse = { items: SlaConfigurationHistoryItem[] };

export function isSlaTaskType(value: string | null | undefined): value is SlaTaskType {
  return value === "qa_rnd_review" || value === "executor_consolidation";
}

export function slaConfigErrorMessage(error: unknown): string {
  if (error instanceof HttpRequestError) {
    if (error.code === "NETWORK") return "Không kết nối được máy chủ.";
    if (error.status === 403) return "Chỉ Quản trị viên được xem và sửa cấu hình SLA.";
    return error.message;
  }
  return "Không tải được cấu hình SLA.";
}

export function fetchSlaConfigurations(): Promise<SlaConfigurationListResponse> {
  return apiJsonRequest<SlaConfigurationListResponse>("/sla-configurations");
}

export function createSlaConfiguration(body: SlaConfigurationCreateRequest): Promise<{ configuration: SlaConfigurationVersion }> {
  return apiJsonRequest<{ configuration: SlaConfigurationVersion }>("/sla-configurations", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchSlaConfigurationHistory(taskType?: SlaTaskType): Promise<SlaConfigurationHistoryResponse> {
  const qs = taskType ? `?taskType=${encodeURIComponent(taskType)}` : "";
  return apiJsonRequest<SlaConfigurationHistoryResponse>(`/sla-configurations/history${qs}`);
}
