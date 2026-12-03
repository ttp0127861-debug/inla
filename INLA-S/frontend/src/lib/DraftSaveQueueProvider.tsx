import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { hasActiveDraftSaves, setDraftSaveNavigator } from "./draftSaveQueue";

/** Mount trong Router, ngoài `<Routes>`: cấp `navigate` cho toast và cảnh báo đóng tab khi còn job. */
export function DraftSaveQueueProvider() {
  const navigate = useNavigate();

  useEffect(() => {
    setDraftSaveNavigator((path) => navigate(path));
    return () => setDraftSaveNavigator(null);
  }, [navigate]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasActiveDraftSaves()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
  return null;
}
