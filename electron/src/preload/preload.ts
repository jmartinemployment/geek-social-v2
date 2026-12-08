import { contextBridge, ipcRenderer } from "electron";
import { CHANNEL, type GeekSocialApp } from "../shared/desktop.ts";
import { libraryWatches, listen } from "./listen.ts";

const ask = (channel: string, ...values: unknown[]) => ipcRenderer.invoke(channel, ...values);

/** The page's watches of the Media Library. When the page goes, they are stopped with it. */
const watches = libraryWatches(ipcRenderer, ask, () => crypto.randomUUID());
window.addEventListener("pagehide", () => watches.stopAll());

/**
 * The few calls the website may make of the app. The main process hears them only from the window's main frame while it shows the
 * website, and checks what each carries.
 */
const app: GeekSocialApp = {
  chooseMedia: () => ask(CHANNEL.fileChoose),
  upload: (fileId, ticket) => ask(CHANNEL.uploadStart, fileId, ticket),
  cancel: () => ask(CHANNEL.uploadCancel),
  onProgress: (listener) => listen(ipcRenderer, CHANNEL.uploadProgress, listener),
  library: {
    chooseLocation: () => ask(CHANNEL.libraryChooseLocation),
    check: (location) => ask(CHANNEL.libraryCheck, location),
    list: (location, folder) => ask(CHANNEL.libraryList, location, folder),
    choose: (location, fileId) => ask(CHANNEL.libraryChoose, location, fileId),
    save: (location, request) => ask(CHANNEL.librarySave, location, request),
    write: (location, request) => ask(CHANNEL.libraryWrite, location, request),
    chooseFolder: (location) => ask(CHANNEL.libraryChooseFolder, location),
    onChange: watches.onChange,
  },
};

contextBridge.exposeInMainWorld("geekSocialApp", app);
