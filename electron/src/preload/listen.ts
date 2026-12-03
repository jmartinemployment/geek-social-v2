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
