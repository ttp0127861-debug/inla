import type { RefObject } from "react";

/** Sentinel ở đáy danh sách cuộn vô hạn: chạm tới thì tải trang kế; lỗi thì hiện «Thử lại». */
export function InfiniteListFooter({
  sentinelRef,
  hasMore,
  loadingMore,
  moreError,
  onRetry,
  testId,
}: {
  sentinelRef: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: string | null;
  onRetry: () => void;
  testId: string;
}) {
  if (!hasMore && !moreError) return null;
  return (
    <div
      ref={sentinelRef}
      data-testid={testId}
      className="flex min-h-8 items-center justify-center text-sm text-[var(--color-text-muted)] [overflow-anchor:none]"
    >
      {loadingMore ? (
        <span role="status">Đang tải thêm</span>
      ) : moreError ? (
        <span role="alert" className="inline-flex items-center gap-3 text-[#b91c1c]">
          {moreError}
          <button type="button" className="font-semibold text-[var(--color-action-primary)]" onClick={onRetry}>
            Thử lại
          </button>
        </span>
      ) : null}
    </div>
  );
}
