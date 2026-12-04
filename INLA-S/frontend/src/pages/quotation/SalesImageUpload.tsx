import { useEffect, useRef, useState } from "react";
import {
  type QuotationAttachment,
} from "../../api/quotations";
import { AttachmentUploadWizard } from "../../components/ui/AttachmentUploadWizard";
import { AttachmentItemCard } from "../../components/ui/AttachmentItemCard";
import { downloadStoredAttachment } from "../../lib/attachmentDownload";
import {
  QUOTATION_ATTACHMENT_MAX_FILES,
  stageSalesAttachments,
  type StagedSalesAttachment,
} from "../../lib/quotationAttachmentUpload";
import { showToast } from "../../components/ui/toast";
import { isImageMimeOrName } from "../../lib/salesImageFiles";
import { readImageDataUrl, releasePreviewUrl } from "./salesImagePreview";

function triggerBlobDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.click();
}

type DraftProps = {
  embedded?: boolean;
  canMutate: boolean;
  /** `null` = GET sales của dòng chưa về. */
  existing: QuotationAttachment[] | null;
  staged: StagedSalesAttachment[];
  removedStorageKeys: string[];
  /** Nhận danh sách file chờ upload mới của dòng (đã chuẩn hóa tên, kiểm tra, giới hạn). */
  onStage: (staged: StagedSalesAttachment[]) => void;
  onUnstage: (key: string) => void;
  onRemoveExisting: (storageKey: string) => void;
  onRestoreExisting?: (storageKey: string) => void;
};

/** Surface nháp: chọn/xóa file chỉ đổi state form, không gọi API. */
function DraftSalesImageUpload({
  embedded,
  canMutate,
  existing,
  staged,
  removedStorageKeys,
  onStage,
  onUnstage,
  onRemoveExisting,
}: DraftProps) {
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ existing, staged, removedStorageKeys });
  useEffect(() => {
    latest.current = { existing, staged, removedStorageKeys };
  });

  const visibleSaved = (existing ?? []).filter((e) => !removedStorageKeys.includes(e.storageKey));
  const listCount = new Set([...visibleSaved.map((e) => e.fileName), ...staged.map((s) => s.fileName)]).size;

  const onFilesAccepted = async (files: File[]) => {
    if (!canMutate || !files.length) return;
    const previews = new Map<File, string>();
    for (const file of files) {
      if (!isImageMimeOrName(file)) continue;
      try {
        previews.set(file, await readImageDataUrl(file));
      } catch {
        // Thumbnail tùy chọn — vẫn nhận file.
      }
    }
    const result = stageSalesAttachments(latest.current, files, (file) => previews.get(file) ?? "");
    for (const message of result.errors) showToast(message, "error");
    const keep = new Set(result.attachments.staged.map((s) => s.key));
    for (const old of latest.current.staged) {
      if (!keep.has(old.key) && old.previewUrl) releasePreviewUrl(old.previewUrl);
    }
    for (const [, url] of previews) {
      if (!result.attachments.staged.some((s) => s.previewUrl === url)) releasePreviewUrl(url);
    }
    setError(null);
    onStage(result.attachments.staged);
  };

  const unstage = (item: StagedSalesAttachment) => {
    if (item.previewUrl) releasePreviewUrl(item.previewUrl);
    onUnstage(item.key);
  };

  const downloadStaged = (item: StagedSalesAttachment) => {
    const url = item.previewUrl || URL.createObjectURL(item.file);
    triggerBlobDownload(url, item.fileName);
    if (!item.previewUrl) setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadSaved = async (file: QuotationAttachment) => {
    setError(null);
    try {
      await downloadStoredAttachment(file.storageKey, file.fileName);
    } catch (downloadError: unknown) {
      setError(downloadError instanceof Error ? downloadError.message : String(downloadError));
    }
  };

  const loading = existing === null;
  if (!canMutate && !loading && listCount === 0 && !error) return null;

  return (
    <div className={`w-full max-w-full min-w-0 ${embedded ? "mt-4" : "mt-6 min-w-0"}`}>
      <AttachmentUploadWizard
        currentCount={0}
        maxFiles={Number.MAX_SAFE_INTEGER}
        hint={`Kéo thả file vào khung này hoặc dùng liên kết «Đính kèm file». Tối đa ${QUOTATION_ATTACHMENT_MAX_FILES} files.`}
        disabled={!canMutate || loading}
        onFilesAccepted={(files) => void onFilesAccepted(files)}
      />

      {error ? <p className="mt-2 text-sm text-[var(--color-semantic-error)]">{error}</p> : null}
      {loading ? <p className="mt-4 text-sm text-[var(--color-text-muted)]">Đang tải danh sách file…</p> : null}
      {listCount > 0 ? (
        <ul className="mt-4 flex w-full min-w-0 flex-col gap-2">
          {staged.map((item) => (
            <li key={item.key}>
              <AttachmentItemCard
                fileName={item.fileName}
                fileSizeBytes={item.size}
                mimeType={item.mimeType}
                thumbnailUrl={item.previewUrl || null}
                onDownload={() => downloadStaged(item)}
                onDelete={canMutate ? () => unstage(item) : undefined}
              />
              {item.replacesSaved ? (
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">Thay thế tệp đã lưu</p>
              ) : null}
            </li>
          ))}
          {visibleSaved
            .filter((file) => !staged.some((s) => s.fileName === file.fileName))
            .map((file) => (
              <li key={file.id}>
                <AttachmentItemCard
                  fileName={file.fileName}
                  fileSizeBytes={file.fileSizeBytes}
                  uploadedAt={canMutate ? undefined : file.uploadedAt}
                  mimeType={file.mimeType}
                  fileExtension={file.fileExtension}
                  state={canMutate ? "default" : "read-only"}
                  onDownload={() => void downloadSaved(file)}
                  onDelete={canMutate ? () => onRemoveExisting(file.storageKey) : undefined}
                />
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

export function SalesImageUpload(props: DraftProps) {
  return <DraftSalesImageUpload {...props} />;
}
