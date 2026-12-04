import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteAttachment,
  listSalesLineAttachments,
  quotationsErrorMessage,
  uploadAttachmentFile,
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
import { guessFileMime, isImageMimeOrName, normalizeSalesImageFile } from "../../lib/salesImageFiles";
import { readImageDataUrl, releasePreviewUrl } from "./salesImagePreview";

function triggerBlobDownload(url: string, fileName: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.click();
}

type ClientAttachment = {
  key: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  previewUrl: string;
  /** Giữ file gốc để upload server sau khi đã có mã báo giá (Lưu nháp), không upload khi chọn file. */
  sourceFile?: File;
  phase: "uploading" | "ready" | "error";
  errorMessage?: string;
};

const FORM_READY_HINT = "Điền đúng thông tin báo giá trước khi đính kèm file.";

type Props = {
  quotationCode: string | null;
  cycleId?: string;
  lineNumber?: number;
  /** Đã list server — bỏ qua GET khi expand lại cùng dòng. */
  attachmentsCache?: QuotationAttachment[];
  onAttachmentsCache?: (attachments: QuotationAttachment[]) => void;
  canMutate: boolean;
  formValidForUpload?: boolean;
  ensureQuotationCode?: () => Promise<string | null>;
  embedded?: boolean;
};

function LegacySalesImageUpload({
  quotationCode,
  lineNumber,
  attachmentsCache,
  onAttachmentsCache,
  canMutate,
  formValidForUpload = false,
  ensureQuotationCode,
  embedded,
}: Props) {
  const [activeCode, setActiveCode] = useState<string | null>(quotationCode);
  const [images, setImages] = useState<QuotationAttachment[]>(() => attachmentsCache ?? []);
  const [clientFiles, setClientFiles] = useState<ClientAttachment[]>([]);
  const [loading, setLoading] = useState(
    () => attachmentsCache === undefined && Boolean(quotationCode) && lineNumber != null,
  );
  const [busyCount, setBusyCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const imagesRef = useRef(images);
  const onAttachmentsCacheRef = useRef(onAttachmentsCache);
  // Cập nhật ref sau commit, không ghi ref trong render.
  useEffect(() => {
    imagesRef.current = images;
    onAttachmentsCacheRef.current = onAttachmentsCache;
  });

  // Mã báo giá từ props đổi → đồng bộ activeCode ngay trong render.
  const [syncedCode, setSyncedCode] = useState(quotationCode);
  if (quotationCode !== syncedCode) {
    setSyncedCode(quotationCode);
    setActiveCode(quotationCode);
  }

  const uploadEnabled = Boolean(activeCode && canMutate && formValidForUpload);
  const listCount = images.length + clientFiles.length;
  const uploadReady = formValidForUpload && Boolean(activeCode || ensureQuotationCode);

  // Phần đồng bộ (xóa danh sách / bật loading) chạy trong render ở khối dưới; ở đây chỉ GET.
  const reload = useCallback(() => {
    if (!activeCode || lineNumber == null) return;
    listSalesLineAttachments(activeCode, lineNumber)
      .then((result) => {
        const salesAttachments = result.attachments.filter(
          (file) => !file.deletedAt && file.section === "sales",
        );
        setImages(salesAttachments);
        onAttachmentsCacheRef.current?.(salesAttachments);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        setError(quotationsErrorMessage(loadError));
        setLoading(false);
      });
  }, [activeCode, lineNumber]);

  // Cache, mã hoặc dòng đổi → trong render: có cache thì dùng cache; thiếu mã/dòng thì xóa danh sách;
  // còn lại bật loading để effect GET.
  const [cacheAppliedFor, setCacheAppliedFor] = useState({ attachmentsCache, activeCode, lineNumber });
  if (
    cacheAppliedFor.attachmentsCache !== attachmentsCache ||
    cacheAppliedFor.activeCode !== activeCode ||
    cacheAppliedFor.lineNumber !== lineNumber
  ) {
    setCacheAppliedFor({ attachmentsCache, activeCode, lineNumber });
    if (attachmentsCache !== undefined) {
      setImages(attachmentsCache);
      setLoading(false);
      setError(null);
    } else if (!activeCode || lineNumber == null) {
      setImages([]);
    } else {
      setLoading(true);
    }
  }

  useEffect(() => {
    if (attachmentsCache !== undefined) return;
    reload();
  }, [reload, attachmentsCache, lineNumber]);

  const onDownloadStored = async (file: QuotationAttachment) => {
    setError(null);
    try {
      await downloadStoredAttachment(file.storageKey, file.fileName);
    } catch (downloadError: unknown) {
      setError(downloadError instanceof Error ? downloadError.message : String(downloadError));
    }
  };

  const removeClientFile = (key: string) => {
    setClientFiles((prev) => {
      const item = prev.find((row) => row.key === key);
      if (item) releasePreviewUrl(item.previewUrl);
      return prev.filter((row) => row.key !== key);
    });
  };

  /** Chỉ khi đã có mã báo giá (sau Lưu nháp / edit), không tự tạo quotation khi chọn file. */
  const uploadClientFile = async (key: string, file: File, stagedPreviewUrl: string) => {
    if (!formValidForUpload || !activeCode) return;

    const setRowPhase = (phase: ClientAttachment["phase"], errorMessage?: string) => {
      setClientFiles((prev) =>
        prev.map((row) =>
          row.key === key ? { ...row, phase, ...(errorMessage != null ? { errorMessage } : {}) } : row,
        ),
      );
    };

    try {
      setBusyCount((n) => n + 1);
      setRowPhase("uploading");
      const attachment = await uploadAttachmentFile(activeCode, normalizeSalesImageFile(file), "sales");
      setLocalPreviews((prev) => ({ ...prev, [attachment.id]: stagedPreviewUrl }));
      setImages((prev) => {
        const next = [...prev, attachment];
        onAttachmentsCacheRef.current?.(next);
        return next;
      });
      setClientFiles((prev) => prev.filter((row) => row.key !== key));
      setError(null);
    } catch (uploadError: unknown) {
      const message = quotationsErrorMessage(uploadError);
      setRowPhase("ready", message);
      setError(message);
    } finally {
      setBusyCount((n) => Math.max(0, n - 1));
      setClientFiles((prev) =>
        prev.map((row) =>
          row.key === key && row.phase === "uploading" ? { ...row, phase: "ready" as const } : row,
        ),
      );
    }
  };

  const processFiles = async (accepted: File[]) => {
    if (!canMutate || !accepted.length) return;

    const staged: ClientAttachment[] = [];

    for (const file of accepted) {
      let previewUrl = "";
      if (isImageMimeOrName(file)) {
        try {
          previewUrl = await readImageDataUrl(file);
        } catch {
          // Thumbnail tùy chọn — vẫn chấp nhận file.
        }
      }

      const key = `client-${Date.now()}-${Math.random().toString(36).slice(2)}-${staged.length}`;
      staged.push({
        key,
        fileName: file.name,
        fileSizeBytes: file.size,
        mimeType: file.type || guessFileMime(file),
        previewUrl,
        sourceFile: file,
        phase: "ready",
      });
    }

    if (staged.length > 0) {
      setClientFiles((prev) => {
        const room = QUOTATION_ATTACHMENT_MAX_FILES - imagesRef.current.length - prev.length;
        if (room <= 0) return prev;
        return [...prev, ...staged.slice(0, room)];
      });
      if (activeCode && formValidForUpload) {
        for (const row of staged) {
          if (row.sourceFile) {
            void uploadClientFile(row.key, row.sourceFile, row.previewUrl);
          }
        }
      }
    }

    if (staged.length > 0) {
      setError(null);
    }
  };

  const onDelete = async (attachmentId: string) => {
    if (!activeCode) return;
    setError(null);
    try {
      if (uploadEnabled) {
        await deleteAttachment(activeCode, attachmentId);
      }
      setLocalPreviews((prev) => {
        const url = prev[attachmentId];
        if (url) releasePreviewUrl(url);
        const next = { ...prev };
        delete next[attachmentId];
        return next;
      });
      setImages((prev) => {
        const next = prev.filter((item) => item.id !== attachmentId);
        onAttachmentsCacheRef.current?.(next);
        return next;
      });
    } catch (deleteError: unknown) {
      setError(quotationsErrorMessage(deleteError));
    }
  };

  if (!canMutate && !loading && listCount === 0 && !error) {
    return null;
  }

  const itemState = canMutate ? "default" : "read-only";
  const uploading = busyCount > 0;

  return (
    <div className={`w-full max-w-full min-w-0 ${embedded ? "mt-4" : "mt-6 min-w-0"}`}>
      <AttachmentUploadWizard
        currentCount={listCount}
        disabled={!canMutate}
        ready={uploadReady}
        readyHint={FORM_READY_HINT}
        uploading={uploading}
        onFilesAccepted={(files) => void processFiles(files)}
      />

      {error ? <p className="mt-2 text-sm text-[var(--color-semantic-error)]">{error}</p> : null}

      {loading && listCount === 0 ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">Đang tải danh sách file…</p>
      ) : null}
      {listCount > 0 ? (
        <ul className="mt-4 flex w-full min-w-0 flex-col gap-2">
          {clientFiles.map((item) => (
            <li key={item.key}>
              <AttachmentItemCard
                fileName={item.fileName}
                fileSizeBytes={item.fileSizeBytes}
                mimeType={item.mimeType}
                thumbnailUrl={item.previewUrl || null}
                state={item.phase === "uploading" ? "uploading" : item.phase === "error" ? "error" : "default"}
                errorMessage={item.errorMessage}
                downloadDisabledReason="Tệp chưa lưu không có bản xem trước để tải."
                onDownload={
                  item.previewUrl ? () => triggerBlobDownload(item.previewUrl, item.fileName) : undefined
                }
                onDelete={canMutate ? () => removeClientFile(item.key) : undefined}
              />
            </li>
          ))}
          {images.map((file) => {
            const preview = localPreviews[file.id];
            return (
              <li key={file.id}>
                <AttachmentItemCard
                  fileName={file.fileName}
                  fileSizeBytes={file.fileSizeBytes}
                  uploadedAt={canMutate ? undefined : file.uploadedAt}
                  mimeType={file.mimeType}
                  fileExtension={file.fileExtension}
                  thumbnailUrl={preview ?? null}
                  state={itemState}
                  onDownload={() => void onDownloadStored(file)}
                  onDelete={canMutate ? () => void onDelete(file.id) : undefined}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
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

export function SalesImageUpload(props: Parameters<typeof LegacySalesImageUpload>[0] | DraftProps) {
  if ("onStage" in props) return <DraftSalesImageUpload {...props} />;
  return <LegacySalesImageUpload {...props} />;
}
