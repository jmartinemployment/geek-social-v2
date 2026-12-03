import type { z } from "zod";
import { readIfThere, removeFile, replaceFile } from "./json-file.ts";

/** The system's own secure storage (the Keychain on a Mac, the user's protected data on Windows), as Electron's safeStorage offers it. */
export interface SecureStorage {
  isAsyncEncryptionAvailable: () => Promise<boolean>;
  encryptStringAsync: (text: string) => Promise<Buffer>;
  decryptStringAsync: (locked: Buffer) => Promise<{ result: string; shouldReEncrypt: boolean }>;
}

/**
 * The system's secure storage did not let the app in. Whether it is missing or Deny was pressed is not said, so the words are for
 * both. What the storage itself said is kept as the cause.
 */
export class StorageRefusedError extends Error {
  constructor(cause: unknown) {
    super("This computer's secure storage did not let the uploader keep your sign-in. On a Mac, if you pressed Deny, try again and choose Always Allow.", { cause });
    this.name = "StorageRefusedError";
  }
}

/** The file opened, but what is in it is not what the app keeps there. */
export class CorruptFileError extends Error {
  constructor(cause: unknown) {
    super("What is kept on this computer could not be read.", { cause });
    this.name = "CorruptFileError";
  }
}

/** A value kept on this computer, locked by its secure storage. It is never written unlocked. */
export class LockedFile<T> {
  readonly #path: string;
  readonly #storage: SecureStorage;
  readonly #shape: z.ZodType<T>;

  constructor(path: string, storage: SecureStorage, shape: z.ZodType<T>) {
    this.#path = path;
    this.#storage = storage;
    this.#shape = shape;
  }

  async read(): Promise<T | null> {
    const locked = await readIfThere(this.#path);
    if (!locked) return null;
    let opened = await this.#ask(() => this.#storage.decryptStringAsync(locked));
    if (opened.shouldReEncrypt) {
      opened = await this.#ask(() => this.#storage.decryptStringAsync(locked));
      await this.#lock(opened.result);
    }
    try {
      return this.#shape.parse(JSON.parse(opened.result));
    } catch (err) {
      throw new CorruptFileError(err);
    }
  }

  async write(value: T): Promise<void> {
    await this.#lock(JSON.stringify(value));
  }

  async remove(): Promise<void> {
    await removeFile(this.#path);
  }

  async #lock(text: string): Promise<void> {
    await replaceFile(this.#path, await this.#ask(() => this.#storage.encryptStringAsync(text)));
  }

  async #ask<A>(call: () => Promise<A>): Promise<A> {
    let available: boolean;
    try {
      available = await this.#storage.isAsyncEncryptionAvailable();
    } catch (err) {
      throw new StorageRefusedError(err);
    }
    if (!available) throw new StorageRefusedError(new Error("safeStorage says encryption is not available."));
    try {
      return await call();
    } catch (err) {
      throw new StorageRefusedError(err);
    }
  }
}
