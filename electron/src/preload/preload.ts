import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { CHANNEL, type UploaderApi } from "../shared/desktop.ts";

const ask = (channel: string, ...values: unknown[]) => ipcRenderer.invoke(channel, ...values);

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const heard = (_: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, heard);
  return () => ipcRenderer.removeListener(channel, heard);
}

/** The few calls the window may make. Each is checked again in the main process. */
const api: UploaderApi = {
  signIn: {
    state: () => ask(CHANNEL.signInState),
    start: () => ask(CHANNEL.signInStart),
    cancel: () => ask(CHANNEL.signInCancel),
    out: () => ask(CHANNEL.signOut),
    onChanged: (listener) => listen(CHANNEL.signInChanged, listener),
  },
  file: {
    choose: () => ask(CHANNEL.fileChoose),
  },
  upload: {
    start: (fileId) => ask(CHANNEL.uploadStart, fileId),
    cancel: () => ask(CHANNEL.uploadCancel),
    onProgress: (listener) => listen(CHANNEL.uploadProgress, listener),
  },
  openLink: (name) => ask(CHANNEL.linkOpen, name),
};

contextBridge.exposeInMainWorld("uploader", api);
