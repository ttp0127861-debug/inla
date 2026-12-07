import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import {
  QUOTATION_ATTACHMENT_MAX_FILES,
  quotationAttachmentMaxFilesError,
  selectFilesWithinUploadLimit,
} from "../../lib/quotationAttachmentUpload";
import { showToast } from "./toast";

const UPLOAD_LINK_LABEL = "Đính kèm file";

function CloudUploadIcon() {
  return (
    <svg
      className="mx-auto h-10 w-10 text-[#1C8B44]"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7 16a4 4 0 01-.88-7.903 5 5 0 019.288-2.384A4.978 4.978 0 0118 10a4.5 4.5 0 011.5 8.75H7z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 12v6m0-3l-2 2m2-2l2 2" />
    </svg>
  );
}

export type AttachmentUploadWizardProps = {
  currentCount: number;
  maxFiles?: number;
  disabled?: boolean;
  /** Viền xanh khi true, đỏ khi false (mặc định xanh). */
  ready?: boolean;
  readyHint?: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  uploading?: boolean;
  onFilesAccepted: (files: File[]) => void;
};

export function AttachmentUploadWizard({
  currentCount,
  maxFiles = QUOTATION_ATTACHMENT_MAX_FILES,
  disabled = false,
  ready = true,
  readyHint,
  hint,
  accept,
  multiple = true,
  uploading = false,
  onFilesAccepted,
}: AttachmentUploadWizardProps) {
  const [dragOver, setDragOver] = useState(false);
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const atLimit = currentCount >= maxFiles;
  const show = !disabled && !atLimit;

  useEffect(() => {
    if (!uploadMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setUploadMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [uploadMenuOpen]);

  const handleIncoming = (incoming: FileList | File[]) => {
    const picked = Array.from(incoming);
    if (!picked.length) return;
    const { accepted, limitRejected } = selectFilesWithinUploadLimit(picked, currentCount, maxFiles);
    if (limitRejected) {
      showToast(quotationAttachmentMaxFilesError(maxFiles), "error");
    }
    if (accepted.length > 0) {
      onFilesAccepted(accepted);
    }
  };

  const acceptDrop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  if (!show) return null;

  const dropzoneBorderClass = ready ? "border-[#1C8B44]" : "border-[var(--color-semantic-error)]";

  return (
  <>
      <input
        ref={fileInputRef}
        id={fileInputId}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        aria-label={UPLOAD_LINK_LABEL}
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          setUploadMenuOpen(false);
          if (files.length) handleIncoming(files);
        }}
      />

      <div
        ref={menuRef}
        className={`relative rounded-[var(--radius-md)] border border-dashed bg-white p-5 ${dropzoneBorderClass} ${
          dragOver ? "bg-[#f0fdf4]" : ""
        }`}
        onDragEnter={acceptDrop}
        onDragOver={(e) => {
          acceptDrop(e);
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDragOver(false);
        }}
        onDrop={(e) => {
          acceptDrop(e);
          setDragOver(false);
          handleIncoming(e.dataTransfer.files);
        }}
      >
        <CloudUploadIcon />
        <div className="relative mt-2 flex justify-center">
          <button
            type="button"
            className="cursor-pointer text-sm font-semibold text-[#1C8B44] underline decoration-[#1C8B44] underline-offset-2 hover:text-[#166534]"
            aria-expanded={uploadMenuOpen}
            aria-haspopup="menu"
            onClick={() => setUploadMenuOpen((open) => !open)}
          >
            {UPLOAD_LINK_LABEL}
          </button>
          {uploadMenuOpen ? (
            <div
              role="menu"
              className="absolute top-full z-10 mt-1 min-w-[14rem] rounded border border-[var(--color-border)] bg-white py-1 shadow-md"
            >
              <button
                type="button"
                role="menuitem"
                className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-[var(--color-text-body)] hover:bg-[#f3f4f6]"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setUploadMenuOpen(false);
                  fileInputRef.current?.click();
                }}
              >
                Chọn file từ thiết bị
              </button>
            </div>
          ) : null}
        </div>
        {!ready && readyHint ? (
          <p className="mt-2 text-center text-sm font-semibold text-[var(--color-semantic-error)]">{readyHint}</p>
        ) : (
          <p className="mt-2 text-center text-sm text-[var(--color-text-muted)]">
            {uploading
              ? "Đang tải file lên…"
              : hint ?? `Kéo thả file vào khung này hoặc dùng liên kết «${UPLOAD_LINK_LABEL}». Tối đa ${maxFiles} files.`}
          </p>
        )}
      </div>
    </>
  );
}
