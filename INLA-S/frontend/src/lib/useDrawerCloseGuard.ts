import { useCallback, useRef } from "react";

export type DrawerFormState = { dirty: boolean; saving: boolean };

const DISCARD_MESSAGE = "Có thay đổi chưa lưu. Đóng sẽ mất dữ liệu đã nhập. Bạn vẫn muốn đóng?";

/** Đóng drawer form (nền, ×, «Hủy»): đang lưu thì không đóng, đã nhập dữ liệu thì hỏi trước. */
export function useDrawerCloseGuard(onClose: () => void) {
  const state = useRef<DrawerFormState>({ dirty: false, saving: false });
  const onFormStateChange = useCallback((next: DrawerFormState) => {
    state.current = next;
  }, []);
  const requestClose = useCallback(() => {
    if (state.current.saving) return;
    if (state.current.dirty && !window.confirm(DISCARD_MESSAGE)) return;
    onClose();
  }, [onClose]);
  return { requestClose, onFormStateChange };
}
