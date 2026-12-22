import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { hasUnsavedDraftSaves, setDraftSaveNavigator, setDraftSaveOwner } from "./draftSaveQueue";

/** Mount trong Router, ngoài `<Routes>`: cấp `navigate` cho toast và cảnh báo đóng tab khi còn job chưa lưu xong (kể cả job lỗi). */
export function DraftSaveQueueProvider() {
  const navigate = useNavigate();
  const username = useAuth().user?.username;

  // Đăng xuất chưa bỏ gì (đúng chủ đăng nhập lại vẫn còn); người khác đăng nhập thì bỏ job của người trước.
  useEffect(() => {
    if (username) setDraftSaveOwner(username);
  }, [username]);

  useEffect(() => {
    setDraftSaveNavigator((path) => navigate(path));
    return () => setDraftSaveNavigator(null);
  }, [navigate]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedDraftSaves()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
  return null;
}
