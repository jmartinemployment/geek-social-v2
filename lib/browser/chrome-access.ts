import { createChromeApp, type ChromeAccess, type FileHandle, type FolderHandle, type Sending } from "@/lib/browser/chrome-library";
import type { GeekSocialApp } from "@/lib/browser/app-bridge";
import { keptFolder } from "@/lib/browser/kept-folder";

/**
 * Chrome's own parts the Media Library uses: the folder and file pickers (File System Access), the upload with its progress
 * (XMLHttpRequest, since fetch reports none), the screen kept awake while a file is sent, and the folder kept in IndexedDB.
 */

interface ChromeWindow {
  showDirectoryPicker(options: { id?: string; mode: "read" | "readwrite"; startIn?: FolderHandle }): Promise<FolderHandle>;
  showOpenFilePicker(options: { multiple: false; types: { description: string; accept: Record<string, string[]> }[] }): Promise<FileHandle[]>;
}

/** Whether this browser can open a folder for the site: Google Chrome and Edge can; Safari and Firefox cannot. */
export function hasFolderAccess(scope: unknown): boolean {
  return typeof (scope as Partial<ChromeWindow> | undefined)?.showDirectoryPicker === "function";
}

function send(request: { url: string; token: string; contentType: string; file: File }, events: { sent(bytes: number): void; bodyDone(): void }): Sending {
  const xhr = new XMLHttpRequest();
  const answer = new Promise<{ status: number; body: string }>((resolve, reject) => {
    xhr.upload.onprogress = (event) => events.sent(event.loaded);
    xhr.upload.onload = () => events.bodyDone();
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new DOMException("The upload was cancelled.", "AbortError"));
  });
  xhr.open("POST", request.url);
  xhr.setRequestHeader("Authorization", `Bearer ${request.token}`);
  xhr.setRequestHeader("Content-Type", request.contentType);
  xhr.send(request.file);
  return { answer, abort: () => xhr.abort() };
}

const access = (scope: Window & ChromeWindow): ChromeAccess => ({
  // A folder inside the library is only read for its place in it: the library's own handle writes.
  pickFolder: (start) =>
    start
      ? scope.showDirectoryPicker({ id: "geek-social-v2-inside", mode: "read", startIn: start })
      : scope.showDirectoryPicker({ id: "geek-social-v2-library", mode: "readwrite" }),
  pickFile: async (endings) => {
    const [handle] = await scope.showOpenFilePicker({ multiple: false, types: [{ description: "Videos, images and PDFs", accept: endings }] });
    return handle.getFile();
  },
  kept: keptFolder,
  fetch: (input, init) => scope.fetch(input, init),
  send,
  onFocus: (listener) => {
    const heard = () => {
      if (scope.document.visibilityState === "visible") listener();
    };
    scope.addEventListener("focus", heard);
    scope.document.addEventListener("visibilitychange", heard);
    return () => {
      scope.removeEventListener("focus", heard);
      scope.document.removeEventListener("visibilitychange", heard);
    };
  },
  keepAwake: async () => {
    const lock = await scope.navigator.wakeLock?.request("screen");
    return () => void lock?.release();
  },
  randomUuid: () => scope.crypto.randomUUID(),
  sha256Hex: async (text) =>
    Array.from(new Uint8Array(await scope.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, "0")).join(""),
});

let made: GeekSocialApp | null = null;

/** The one Chrome library for this page, made the first time it is asked for. */
export function chromeApp(scope: Window): GeekSocialApp {
  made ??= createChromeApp(access(scope as Window & ChromeWindow));
  return made;
}
