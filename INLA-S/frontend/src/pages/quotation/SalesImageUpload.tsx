import { useEffect, useRef, useState } from "react";
import {
  deleteAttachment,
  quotationsErrorMessage,
  uploadAttachmentFile,
  type QuotationAttachment,
} from "../../api/quotations";
import { presignedDownloadUrl } from "../../api/storage";
import { AttachmentUploadWizard } from "../../components/ui/AttachmentUploadWizard";
import { AttachmentItemCard } from "../../components/ui/AttachmentItemCard";
import { QUOTATION_ATTACHMENT_MAX_FILES } from "../../lib/quotationAttachmentUpload";
import { guessFileMime, isImageMimeOrName, normalizeSalesImageFile } from "../../lib/salesImageFiles";
import { readImageDataUrl, releasePreviewUrl } from "./salesImagePreview";

const DOWNLOAD_PENDING_HINT = "Tệp chưa có bản xem trước để tải xuống.";
const DOWNLOAD_FAILED_MESSAGE = "Tệp chưa tải lên xong hoặc bị lỗi. Mở nháp và đính kèm lại.";
/** Trừ hao để không dùng URL sắp hết hạn. */
const PRESIGN_REUSE_MARGIN_MS = 30_000;
const PRESIGN_ASSUMED_TTL_MS = 5 * 60_000;

const nowMs = () => Date.now();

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
  /** File đã lưu của dòng (từ GET sales); `undefined` = GET sales đang tải. */
  attachmentsCache?: QuotationAttachment[];
  /** Báo cha danh sách file đã lưu sau khi tải lên/xóa thành công. */
  onAttachmentsChange?: (lineNumber: number, items: QuotationAttachment[]) => void;
  canMutate: boolean;
  formValidForUpload?: boolean;
  ensureQuotationCode?: () => Promise<string | null>;
  embedded?: boolean;
};

export function SalesImageUpload({
  quotationCode,
  lineNumber,
  attachmentsCache,
  onAttachmentsChange,
  canMutate,
  formValidForUpload = false,
  ensureQuotationCode,
  embedded,
}: Props) {
  const [activeCode, setActiveCode] = useState<string | null>(quotationCode);
  const [images, setImages] = useState<QuotationAttachment[]>(() => attachmentsCache ?? []);
  const [clientFiles, setClientFiles] = useState<ClientAttachment[]>([]);
  const [busyCount, setBusyCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const imagesRef = useRef(images);
  const presignedUrls = useRef(new Map<string, { url: string; expiresAt: number }>());
  // Cập nhật ref sau commit, không ghi ref trong render.
  useEffect(() => {
    imagesRef.current = images;
  });

  // Mã báo giá từ props đổi → đồng bộ activeCode ngay trong render.
  const [syncedCode, setSyncedCode] = useState(quotationCode);
  if (quotationCode !== syncedCode) {
    setSyncedCode(quotationCode);
    setActiveCode(quotationCode);
  }

  const updateImages = (fn: (prev: QuotationAttachment[]) => QuotationAttachment[]) => {
    const next = fn(imagesRef.current);
    imagesRef.current = next;
    setImages(next);
    if (lineNumber != null) onAttachmentsChange?.(lineNumber, next);
  };

  const uploadEnabled = Boolean(activeCode && canMutate && formValidForUpload);
  const listCount = images.length + clientFiles.length;
  const uploadReady = formValidForUpload && Boolean(activeCode || ensureQuotationCode);

  // Danh sách file đã lưu đến từ GET sales của dòng (prop); đổi prop/mã/dòng → đồng bộ ngay trong render.
  const [appliedFor, setAppliedFor] = useState({ attachmentsCache, activeCode, lineNumber });
  if (
    appliedFor.attachmentsCache !== attachmentsCache ||
    appliedFor.activeCode !== activeCode ||
    appliedFor.lineNumber !== lineNumber
  ) {
    setAppliedFor({ attachmentsCache, activeCode, lineNumber });
    setImages(attachmentsCache ?? []);
  }

  const loading = attachmentsCache === undefined && Boolean(activeCode) && lineNumber != null;

  const downloadStored = async (file: QuotationAttachment) => {
    setError(null);
    try {
      const cached = presignedUrls.current.get(file.storageKey);
      let url = cached && cached.expiresAt - PRESIGN_REUSE_MARGIN_MS > nowMs() ? cached.url : undefined;
      if (!url) {
        url = await presignedDownloadUrl(file.storageKey);
        presignedUrls.current.set(file.storageKey, { url, expiresAt: nowMs() + PRESIGN_ASSUMED_TTL_MS });
      }
      const res = await fetch(url);
      if (!res.ok) {
        presignedUrls.current.delete(file.storageKey);
        throw new Error(`HTTP ${res.status}`);
      }
      const blobUrl = URL.createObjectURL(await res.blob());
      triggerBlobDownload(blobUrl, file.fileName);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 0);
    } catch {
      setError(DOWNLOAD_FAILED_MESSAGE);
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
      updateImages((prev) => [...prev, attachment]);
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

      const key = `client-${nowMs()}-${Math.random().toString(36).slice(2)}-${staged.length}`;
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
      updateImages((prev) => prev.filter((item) => item.id !== attachmentId));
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
                downloadDisabledReason={DOWNLOAD_PENDING_HINT}
                onDownload={() => triggerBlobDownload(item.previewUrl, item.fileName)}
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
                  onDownload={() => void downloadStored(file)}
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