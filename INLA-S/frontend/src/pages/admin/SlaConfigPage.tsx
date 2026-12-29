import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  createSlaConfiguration,
  fetchSlaConfigurationHistory,
  fetchSlaConfigurations,
  isSlaTaskType,
  slaConfigErrorMessage,
  type SlaConfigurationHistoryItem,
  type SlaConfigurationItem,
  type SlaConfigurationListResponse,
  type SlaConfigurationVersion,
  type SlaTaskType,
} from "../../api/slaConfig";
import { Button } from "../../components/ui/Button";
import { DataTable, PageTitle } from "../../components/ui/DataTable";
import { Field } from "../../components/ui/Field";
import { Modal } from "../../components/ui/Modal";
import {
  HISTORY_STATE_LABEL,
  SLA_MESSAGES,
  SLA_TASK_LABEL,
  SLA_TASK_ROLES,
  formatDateTime,
  formatHours,
  parseEffectiveInput,
  parseHoursInput,
} from "../../lib/slaConfigForm";

/** ADM-06..08 — cấu hình SLA theo phiên bản (`/sla-configurations`, `document/ui/ADM/06`). Chỉ ADMIN. */

function hoursPair(newHours: number, resubmitHours: number): string {
  return `Mới ${formatHours(newHours)} giờ, Re-submit ${formatHours(resubmitHours)} giờ`;
}

function scheduledText(item: SlaConfigurationItem): string {
  if (item.scheduled.length === 0) return "—";
  return item.scheduled.map((v) => `Từ ${formatDateTime(v.effectiveFrom)}: ${hoursPair(v.newHours, v.resubmitHours)}`).join("\n");
}

function Notice({ tone, children }: { tone: "error" | "info"; children: string }) {
  const toneClass = tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : "bg-[var(--color-action-soft)] text-[var(--color-text-body)]";
  return (
    <p role={tone === "error" ? "alert" : undefined} className={`mb-4 whitespace-pre-line rounded-[var(--radius-sm)] p-3 text-sm ${toneClass}`}>
      {children}
    </p>
  );
}

export function SlaConfigPage({ modal }: { modal?: "edit" | "history" }) {
  const [data, setData] = useState<SlaConfigurationListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = data === null && error === null;

  useEffect(() => {
    let active = true;
    fetchSlaConfigurations()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(slaConfigErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, []);

  /** Tải lại sau khi lưu (gọi từ sự kiện Lưu). Lỗi tải lại chỉ hiện ở bảng, không chặn đóng modal. */
  const reload = useCallback(async () => {
    try {
      setData(await fetchSlaConfigurations());
      setError(null);
    } catch (loadError) {
      setError(slaConfigErrorMessage(loadError));
    }
  }, []);

  /** Thử lại từ modal: xoá lỗi để hiện lại trạng thái đang tải. */
  const retry = useCallback(() => {
    setError(null);
    void reload();
  }, [reload]);

  const threshold = data?.warningThresholdPercent ?? 50;

  return (
    <>
      <PageTitle title="Cấu hình SLA (thời hạn xử lý công việc)" />
      <p className="mb-4 text-sm text-[var(--color-text-muted)]">
        Ngưỡng cảnh báo Gần đến hạn cố định ở mức {threshold}% thời gian định mức. SLA tính 24/7.
      </p>
      <div className="mb-3 flex justify-end">
        <Button to="/admin/sla/history" variant="secondary">Lịch sử cấu hình</Button>
      </div>
      <DataTable
        columns={["Tên công đoạn", "Vai trò phụ trách", "Luồng Mới (giờ)", "Luồng Re-submit (giờ)", "Hiệu lực từ", "Thay đổi đã lên lịch", "Thao tác"]}
        loading={loading}
        errorMessage={error}
        emptyMessage="Chưa có cấu hình SLA."
        rows={(data?.items ?? []).map((item) => [
          SLA_TASK_LABEL[item.taskType],
          SLA_TASK_ROLES[item.taskType],
          item.current ? formatHours(item.current.newHours) : "Chưa cấu hình",
          item.current ? formatHours(item.current.resubmitHours) : "Chưa cấu hình",
          item.current ? formatDateTime(item.current.effectiveFrom) : "—",
          <span key="scheduled" className="whitespace-pre-line">{scheduledText(item)}</span>,
          <Link
            key="edit"
            to={`/admin/sla/edit?taskType=${item.taskType}`}
            className="font-semibold text-[var(--color-action-primary)]"
            data-testid={`sla-edit-${item.taskType}`}
          >
            Sửa
          </Link>,
        ])}
      />
      {modal === "edit" ? <SlaEditModal items={data?.items ?? null} error={error} onRetry={retry} onSaved={reload} /> : null}
      {modal === "history" ? <SlaHistoryModal /> : null}
    </>
  );
}

type EditForm = { newHours: string; resubmitHours: string; mode: "now" | "scheduled"; effectiveAt: string };
type EditErrors = Partial<Record<"newHours" | "resubmitHours" | "effectiveAt", string>>;

function formFrom(current: SlaConfigurationVersion | null): EditForm {
  return {
    newHours: current ? String(current.newHours) : "",
    resubmitHours: current ? String(current.resubmitHours) : "",
    mode: "now",
    effectiveAt: "",
  };
}

function SlaEditModal({
  items,
  error,
  onRetry,
  onSaved,
}: {
  items: SlaConfigurationItem[] | null;
  error: string | null;
  onRetry: () => void;
  onSaved: () => Promise<void>;
}) {
  const [params] = useSearchParams();
  const rawType = params.get("taskType");
  const taskType = isSlaTaskType(rawType) ? rawType : null;
  const item = taskType ? items?.find((i) => i.taskType === taskType) ?? null : null;

  if (!taskType) {
    return (
      <Modal title="Sửa cấu hình SLA" closeTo="/admin/sla">
        <Notice tone="error">Không tìm thấy công đoạn cần sửa.</Notice>
      </Modal>
    );
  }
  return (
    <Modal title={`Sửa cấu hình SLA — ${SLA_TASK_LABEL[taskType]}`} closeTo="/admin/sla">
      <Notice tone="info">{SLA_MESSAGES.effectNote}</Notice>
      {!item && error ? (
        <>
          <Notice tone="error">{error}</Notice>
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={onRetry} testId="sla-retry">
              Thử lại
            </Button>
          </div>
        </>
      ) : !item ? (
        <p className="text-sm text-[var(--color-text-muted)]">Đang tải cấu hình...</p>
      ) : (
        <SlaEditForm key={taskType} taskType={taskType} current={item.current} onSaved={onSaved} />
      )}
    </Modal>
  );
}

function SlaEditForm({
  taskType,
  current,
  onSaved,
}: {
  taskType: SlaTaskType;
  current: SlaConfigurationVersion | null;
  onSaved: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [form, setForm] = useState<EditForm>(() => formFrom(current));
  const [errors, setErrors] = useState<EditErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    const nextErrors: EditErrors = {};
    const newHours = parseHoursInput(form.newHours);
    const resubmitHours = parseHoursInput(form.resubmitHours);
    if (typeof newHours === "string") nextErrors.newHours = newHours;
    if (typeof resubmitHours === "string") nextErrors.resubmitHours = resubmitHours;
    let effectiveFrom: string | null = null;
    if (form.mode === "scheduled") {
      const parsed = parseEffectiveInput(form.effectiveAt);
      if (typeof parsed === "string") effectiveFrom = parsed;
      else nextErrors.effectiveAt = parsed.error;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || typeof newHours !== "number" || typeof resubmitHours !== "number") return;
    setSaving(true);
    setSaveError(null);
    try {
      await createSlaConfiguration({ taskType, newHours, resubmitHours, effectiveFrom });
      await onSaved();
      navigate("/admin/sla", { replace: true });
    } catch (error) {
      setSaveError(slaConfigErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <>
      {saveError ? <Notice tone="error">{saveError}</Notice> : null}
      <div className="form-stack">
        <Field
          label="Thời gian luồng Mới (giờ)"
          required
          showStaticLabel
          value={form.newHours}
          error={errors.newHours}
          testId="sla-new-hours"
          onChange={(value) => setForm({ ...form, newHours: value })}
        />
        <Field
          label="Thời gian luồng Re-submit (giờ)"
          required
          showStaticLabel
          value={form.resubmitHours}
          error={errors.resubmitHours}
          testId="sla-resubmit-hours"
          onChange={(value) => setForm({ ...form, resubmitHours: value })}
        />
        <fieldset className="grid gap-2 text-sm">
          <legend className="mb-1 font-semibold text-[var(--color-text-body)]">Thời điểm hiệu lực</legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="sla-effective-mode"
              checked={form.mode === "now"}
              onChange={() => setForm({ ...form, mode: "now" })}
            />
            Áp dụng ngay khi lưu
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="sla-effective-mode"
              checked={form.mode === "scheduled"}
              onChange={() => setForm({ ...form, mode: "scheduled" })}
            />
            Từ thời điểm
          </label>
        </fieldset>
        {form.mode === "scheduled" ? (
          <Field
            label="Hiệu lực từ"
            type="datetime-local"
            required
            showStaticLabel
            value={form.effectiveAt}
            error={errors.effectiveAt}
            testId="sla-effective-at"
            onChange={(value) => setForm({ ...form, effectiveAt: value })}
          />
        ) : null}
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button to="/admin/sla" variant="text">Hủy</Button>
        <Button type="button" onClick={() => void submit()} loading={saving} testId="sla-save">
          Lưu
        </Button>
      </div>
    </>
  );
}

function SlaHistoryModal() {
  const [items, setItems] = useState<SlaConfigurationHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchSlaConfigurationHistory()
      .then((result) => {
        if (active) setItems(result.items);
      })
      .catch((loadError: unknown) => {
        if (active) setError(slaConfigErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Modal title="Lịch sử cấu hình SLA" closeTo="/admin/sla" width="max-w-[1080px]">
      <DataTable
        columns={["Thời điểm lưu", "Người lưu", "Công đoạn", "Trước", "Sau", "Hiệu lực từ", "Trạng thái"]}
        loading={items === null && !error}
        errorMessage={error}
        emptyMessage="Chưa có thay đổi cấu hình."
        rows={(items ?? []).map((row) => [
          formatDateTime(row.createdAt),
          row.createdBy,
          SLA_TASK_LABEL[row.taskType],
          row.previous ? hoursPair(row.previous.newHours, row.previous.resubmitHours) : "—",
          hoursPair(row.newHours, row.resubmitHours),
          formatDateTime(row.effectiveFrom),
          HISTORY_STATE_LABEL[row.state],
        ])}
      />
    </Modal>
  );
}
