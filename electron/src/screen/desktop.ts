import type { UploaderApi } from "../shared/desktop.ts";

declare global {
  interface Window {
    readonly uploader: UploaderApi;
  }
}

/** The calls the preload hands the window. It reaches nothing else. */
export const uploader = window.uploader;
