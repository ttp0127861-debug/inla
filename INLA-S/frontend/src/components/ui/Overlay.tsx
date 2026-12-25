import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { OVERLAY_BACKDROP_CLASS } from "../../lib/overlayStacking";

/**
 * Lớp phủ dùng chung cho mọi hộp thoại và ngăn kéo. Vẽ thẳng vào `document.body`: khung app và tab báo giá tạo
 * stacking context `z-0`, nên lớp `fixed` đặt bên trong bị header, sidebar và thanh tab đè lên dù z-index lớn.
 */
export function Overlay({
  children,
  className = "inset-0 grid place-items-center overflow-y-auto p-6",
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return createPortal(
    <div className={`fixed ${OVERLAY_BACKDROP_CLASS} bg-black/40 ${className}`} data-testid={testId}>
      {children}
    </div>,
    document.body,
  );
}
