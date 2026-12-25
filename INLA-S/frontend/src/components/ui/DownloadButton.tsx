export function DownloadIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l4-4m-4 4l-4-4M4 19h16" />
    </svg>
  );
}

/** Nút tải tệp về (icon) dùng chung: thẻ tệp (`AttachmentItemCard`) và tab «File đính kèm». */
export function DownloadButton({
  label = "Tải xuống",
  onClick,
  disabled,
  busy,
  testId,
}: {
  label?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** Đang lấy link tải: hiện spinner và khóa nút. */
  busy?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      title={label}
      aria-busy={busy || undefined}
      disabled={disabled || busy || !onClick}
      onClick={onClick}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[#374151] transition-colors hover:bg-[#f3f4f6] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {busy ? (
        <span className="ui-spin" aria-hidden="true">
          <img src="/icons/button-spinner-secondary.svg" alt="" />
        </span>
      ) : (
        <DownloadIcon />
      )}
    </button>
  );
}
