import { CHANNEL, type LibraryChange, type LibraryLocation } from "../shared/desktop.ts";

/** The part of ipcRenderer that listening needs. */
export interface Ear<E> {
  on: (channel: string, heard: (event: E, value: unknown) => void) => unknown;
  removeListener: (channel: string, heard: (event: E, value: unknown) => void) => unknown;
}

/**
 * Hears `channel` and hands each value to `listener`. The function it returns removes exactly this listener, so a page that listens
 * again after a re-render or a navigation never leaves the earlier one behind. Only the main process tells on `channel`, and it
 * tells values of type T.
 */
export function listen<E, T>(ear: Ear<E>, channel: string, listener: (value: T) => void): () => void {
  const heard = (_: E, value: unknown) => listener(value as T);
  ear.on(channel, heard);
  return () => {
    ear.removeListener(channel, heard);
  };
}

/**
 * Hears `channel` for one watch: the main process tells every watch's changes there, each as `{ watchId, change }`, and only the
 * changes told for `watchId` are handed to `listener`. The function it returns removes exactly this listener.
 */
export function listenFor<E, T>(ear: Ear<E>, channel: string, watchId: string, listener: (change: T) => void): () => void {
  return listen<E, { watchId: string; change: T }>(ear, channel, (told) => {
    if (told.watchId === watchId) listener(told.change);
  });
}

/** Asks the main process on a channel, as ipcRenderer.invoke does. */
export type Ask = (channel: string, ...values: unknown[]) => Promise<unknown>;

/**
 * The page's watches of the Media Library. Each asks the main process to listen to a location under an id of its own, hears only
 * the changes told for that id, and is stopped by the function `onChange` returns, or with every other by `stopAll` when the page
 * goes. A watch the main process refuses is heard as a change of drive: the page checks the same location again, and that check,
 * refused for the same reason, says why where the page shows it.
 */
export function libraryWatches<E>(ear: Ear<E>, ask: Ask, newId: () => string) {
  const watching = new Map<string, () => void>();
  const unwatch = (watchId: string) => {
    const stopListening = watching.get(watchId);
    if (!stopListening) return;
    watching.delete(watchId);
    stopListening();
    void ask(CHANNEL.libraryUnwatch, watchId);
  };
  const onChange = (location: LibraryLocation, listener: (change: LibraryChange) => void): (() => void) => {
    const watchId = newId();
    watching.set(watchId, listenFor<E, LibraryChange>(ear, CHANNEL.libraryChange, watchId, listener));
    ask(CHANNEL.libraryWatch, watchId, location).catch(() => {
      if (watching.has(watchId)) listener({ kind: "drive" });
    });
    return () => unwatch(watchId);
  };
  const stopAll = () => {
    for (const watchId of [...watching.keys()]) unwatch(watchId);
  };
  return { onChange, stopAll };
}
