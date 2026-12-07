import type { KeptFolder, KeptFolderStore } from "@/lib/browser/chrome-library";

/**
 * Which folder is the Media Library in this browser: the folder's handle, kept in IndexedDB because a handle can be kept nowhere
 * else, and the id made for it when it was chosen. It is the one thing this site keeps in browser storage
 * (`test/source-rules.test.ts`). Clearing the site's data forgets it; the library is then chosen again in its settings.
 */

const DATABASE = "geek-social-v2-library";
const STORE = "folder";
const KEY = "library";

function opened(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("This browser's storage could not be opened."));
  });
}

async function inStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await opened();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = act(database.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("This browser's storage could not be read."));
    });
  } finally {
    database.close();
  }
}

export const keptFolder: KeptFolderStore = {
  get: async () => ((await inStore("readonly", (store) => store.get(KEY))) as KeptFolder | undefined) ?? null,
  set: async (kept) => {
    await inStore("readwrite", (store) => store.put(kept, KEY));
  },
};
