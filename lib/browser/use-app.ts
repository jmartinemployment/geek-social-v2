"use client";

import { useMemo, useSyncExternalStore } from "react";
import { findApp, hasAnyApp, type GeekSocialApp } from "@/lib/browser/app-bridge";

const noChanges = () => () => undefined;

/**
 * Where this page is shown: inside the Geek-Social-v2 app (with its bridge), inside an app too old for this site (no Media
 * Library), or in an ordinary browser. Read once the page is in the browser; the server, like an ordinary browser, has no app.
 */
export type Host = { kind: "app"; app: GeekSocialApp } | { kind: "old-app" } | { kind: "browser" };

export function useHost(): Host {
  const exposed = useSyncExternalStore(noChanges, () => (window as Window & { geekSocialApp?: unknown }).geekSocialApp, () => undefined);
  return useMemo((): Host => {
    const app = findApp({ geekSocialApp: exposed });
    if (app) return { kind: "app", app };
    return hasAnyApp({ geekSocialApp: exposed }) ? { kind: "old-app" } : { kind: "browser" };
  }, [exposed]);
}

/** What the page says inside an app too old for the Media Library. */
export const OLD_APP_WORDS = "This copy of the Geek-Social-v2 app is older than this site. Install the new one to upload and to use the Media Library.";
