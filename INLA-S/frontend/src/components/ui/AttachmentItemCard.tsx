import { SkeletonBar } from "./Skeleton";
import { resolveFieldIcon } from "./fieldIcons";
import { formatAttachmentBytes, attachmentExtensionBadge } from "./attachmentFormat";

export type AttachmentItemState = "default" | "uploading" | "read-only" | "error";

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l4-4m-4 4l-4-4M4 19h16" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-5 w-5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M9 7V5h6v2m-7 4v6m4-6v6m4-6v6M6 7l1 12h10l1-12" />
    </svg>
  );
}

function formatAttachmentUploadedAt(iso: string): string {
  const date = new Date(iso);
  if (!iso.trim() || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function IconActionButton({
  label,
  onClick,
  disabled,
  destructive,
  testId,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={label}
      disabled={disabled || !onClick}
      onClick={onClick}
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#374151] transition-colors hover:bg-[#f3f4f6] disabled:cursor-not-allowed disabled:opacity-40 ${
        destructive ? "text-[var(--color-semantic-error)] hover:bg-[#fef2f2]" : ""
      }`}
    >
      {destructive ? <TrashIcon /> : <DownloadIcon />}
    </button>
  );
}

type Props = {
  fileName: string;
  fileSizeBytes?: number;
  /** Có giá trị (kể cả chuỗi rỗng) → layout view: cột dung lượng + thời gian upload. */
  uploadedAt?: string;
  mimeType?: string;
  fileExtension?: string;
  /** Blob/object URL trong phiên edit; view / sau reload không có → icon + badge. */
  thumbnailUrl?: string | null;
  state?: AttachmentItemState;
  errorMessage?: string;
  downloadDisabledReason?: string;
  onDownload?: () => void;
  onDelete?: () => void;
  /** `data-testid` của nút tải xuống / xóa (SIT). */
  downloadTestId?: string;
  deleteTestId?: string;
};

export function AttachmentItemCard({
  fileName,
  fileSizeBytes,
  uploadedAt,
  mimeType = "",
  fileExtension,
  thumbnailUrl,
  state = "default",
  errorMessage = "Xảy ra lỗi khi tải file.",
  downloadDisabledReason = "Tải xuống sẽ khả dụng sau khi có API S3.",
  onDownload,
  onDelete,
  downloadTestId,
  deleteTestId,
}: Props) {
  const badge = attachmentExtensionBadge(fileName, mimeType, fileExtension);
  const sizeLabel = fileSizeBytes != null ? formatAttachmentBytes(fileSizeBytes) : "—";
  const timeLabel = uploadedAt != null ? formatAttachmentUploadedAt(uploadedAt) : null;
  const showThumbImage = Boolean(thumbnailUrl);
  const readOnly = state === "read-only";
  const uploading = state === "uploading";
  const errored = state === "error";
  const canDownload = Boolean(onDownload);
  const downloadTitle = canDownload ? "Tải xuống" : downloadDisabledReason;
  const viewMeta = timeLabel != null && !errored && !uploading;

  const fileMark = (
    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--color-surface-background,#f3f4f6)]">
      {showThumbImage ? (
        <img src={thumbnailUrl!} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center text-[#6b7280]">
          {resolveFieldIcon({ iconKind: "file", label: "File" })}
        </span>
      )}
      <span className="absolute bottom-0 right-0 rounded-[2px] bg-[var(--color-semantic-error,#ef4444)] px-0.5 py-px text-[6px] font-extrabold leading-none text-white">
        {badge}
      </span>
    </div>
  );

  const actions = errored ? (
    <p className="max-w-[11rem] shrink-0 text-right text-xs text-[var(--color-semantic-error)]">{errorMessage}</p>
  ) : uploading ? (
    <div className="flex w-[11rem] shrink-0 flex-col items-end gap-1">
      <p className="text-xs font-medium text-[var(--color-action-primary)]">Đang tải lên…</p>
      <div className="h-1 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
        <div className="animate-pulse h-full w-full rounded-full bg-[var(--color-action-primary)] opacity-70" />
      </div>
    </div>
  ) : (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <IconActionButton
        label={downloadTitle}
        onClick={canDownload ? onDownload : undefined}
        disabled={!canDownload}
        testId={downloadTestId}
      />
      {!readOnly && onDelete ? (
        <IconActionButton label="Xóa" onClick={onDelete} destructive testId={deleteTestId} />
      ) : null}
    </div>
  );

  if (viewMeta) {
    return (
      <div className="@container w-full min-w-0 rounded-[var(--radius-sm)] border border-[#e5e7eb] bg-white px-3.5 py-2.5">
        <div className="grid w-full min-w-0 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 @min-[32rem]:grid-cols-[2.5rem_minmax(0,1fr)_6rem_11rem_auto]">
          {fileMark}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#111827]" title={fileName}>
              {fileName}
            </p>
            <p className="mt-0.5 flex min-w-0 gap-3 text-xs text-[#6b7280] @min-[32rem]:hidden">
              <span className="shrink-0 tabular-nums">{sizeLabel}</span>
              <span className="min-w-0 truncate tabular-nums" title={timeLabel}>
                {timeLabel}
              </span>
            </p>
          </div>
          <span className="hidden min-w-0 truncate text-right text-xs tabular-nums whitespace-nowrap text-[#6b7280] @min-[32rem]:block">
            {sizeLabel}
          </span>
          <span
            className="hidden min-w-0 truncate text-right text-xs tabular-nums whitespace-nowrap text-[#6b7280] @min-[32rem]:block"
            title={timeLabel}
          >
            {timeLabel}
          </span>
          {actions}
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[#e5e7eb] bg-white px-3.5 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {fileMark}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#111827]" title={fileName}>
            {fileName}
          </p>
          <p className="text-xs text-[#6b7280]">{sizeLabel}</p>
        </div>
      </div>
      {actions}
    </div>
  );
}
/** Shimmer đúng khung một thẻ tệp (ô biểu tượng 40px, tên, dòng phụ) — dùng khi danh sách tệp đang tải. */
export function AttachmentItemCardSkeleton({ testId }: { testId?: string }) {
  return (
    <div
      className="flex w-full min-w-0 items-center gap-3 rounded-[var(--radius-sm)] border border-[#e5e7eb] bg-white px-3.5 py-2.5"
      data-testid={testId}
      aria-hidden
    >
      <SkeletonBar className="h-10 w-10 shrink-0 rounded-[var(--radius-sm)]" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <SkeletonBar className="h-4 w-48" />
        <SkeletonBar className="h-3 w-24" />
      </div>
    </div>
  );
}
