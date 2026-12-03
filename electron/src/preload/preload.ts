import { contextBridge, ipcRenderer } from "electron";
import { CHANNEL, type GeekSocialApp } from "../shared/desktop.ts";
import { listen } from "./listen.ts";

const ask = (channel: string, ...values: unknown[]) => ipcRenderer.invoke(channel, ...values);

/**
 * The few calls the website may make of the app. The main process hears them only from the window's main frame while it shows the
 * website, and checks what each carries.
 */
const app: GeekSocialApp = {
  chooseVideo: () => ask(CHANNEL.fileChoose),
  upload: (fileId, ticket) => ask(CHANNEL.uploadStart, fileId, ticket),
  cancel: () => ask(CHANNEL.uploadCancel),
  onProgress: (listener) => listen(ipcRenderer, CHANNEL.uploadProgress, listener),
};

contextBridge.exposeInMainWorld("geekSocialApp", app);
