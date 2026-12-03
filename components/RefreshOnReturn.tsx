"use client";

import { useEffect } from "react";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";

/**
 * Has the server read the page again when the person comes back to the window: it regains focus, or becomes visible. An account is
 * connected on the platform's own page in the computer's browser; when the person returns to the Geek-Social-v2 app, its Accounts
 * page shows what is connected now rather than what was connected when it was opened. A burst of both events is one more read.
 */
export function RefreshOnReturn() {
  const { refresh } = useServerRefresh();
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  return null;
}
