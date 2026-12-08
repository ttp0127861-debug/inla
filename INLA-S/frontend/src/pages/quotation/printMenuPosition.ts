/** Khoảng cách tối thiểu tới mép cửa sổ và giữa nút với menu (px). */
const MARGIN = 8;
const GAP = 4;
/** Chiều cao ước lượng trước khi đo được menu thật (2 mục). */
export const MENU_HEIGHT_GUESS = 88;

export type MenuPos = { top: number; right: number };

/**
 * Vị trí menu (fixed, theo cửa sổ): canh phải theo nút, mở xuống; không đủ chỗ phía dưới thì mở lên.
 * Menu render qua portal vào `document.body` nên không bị vùng cuộn / hàng SKU dính của bảng che.
 */
export function printMenuPosition(
  button: Pick<DOMRect, "top" | "bottom" | "right">,
  menuHeight: number,
  viewport: { width: number; height: number },
): MenuPos {
  const right = Math.max(MARGIN, viewport.width - button.right);
  const below = button.bottom + GAP;
  const fitsBelow = below + menuHeight <= viewport.height - MARGIN;
  const above = button.top - GAP - menuHeight;
  const top = fitsBelow || above < MARGIN ? below : above;
  return { top, right };
}
