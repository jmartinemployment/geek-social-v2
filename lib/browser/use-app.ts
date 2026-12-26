"use client";

import { useMemo, useSyncExternalStore } from "react";
import { findApp, hasAnyApp, type GeekSocialApp } from "@/lib/browser/app-bridge";
import { chromeApp, hasFolderAccess } from "@/lib/browser/chrome-access";

const noChanges = () => () => undefined;

/**
 * Where this page is shown, for its files and its Media Library: inside the Geek-Social-v2 window (its bridge, with lasting access to
 * the drive), inside a window too old for this site, in Google Chrome (Chrome's own folder access, plans/workflow-ready-to-test.md
 * Step 2a), or in a browser that can open no folder (Safari, Firefox). Read once the page is in the browser; the server has none.
 */
export type Host = { kind: "app"; app: GeekSocialApp; where: "window" | "chrome" } | { kind: "old-app" } | { kind: "browser" };

export function useHost(): Host {
  const exposed = useSyncExternalStore(noChanges, () => (window as Window & { geekSocialApp?: unknown }).geekSocialApp, () => undefined);
  const canOpenFolders = useSyncExternalStore(noChanges, () => hasFolderAccess(window), () => false);
  return useMemo((): Host => {
    const app = findApp({ geekSocialApp: exposed });
    if (app) return { kind: "app", app, where: "window" };
    if (hasAnyApp({ geekSocialApp: exposed })) return { kind: "old-app" };
    if (canOpenFolders) return { kind: "app", app: chromeApp(window), where: "chrome" };
    return { kind: "browser" };
  }, [exposed, canOpenFolders]);
}

/** What the page says inside a window too old for local folder sync. */
export const OLD_APP_WORDS = "This copy of the desktop app is older than this site. Install the latest version to sync a local folder.";

/** What the page says in a browser that cannot open a local folder. */
export const NO_FOLDER_WORDS = "Open this page in the desktop app or Google Chrome to sync a local folder on your computer. Your Cloud library works in every browser.";
