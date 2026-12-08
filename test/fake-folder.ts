import type { FileHandle, FolderHandle, Writable } from "@/lib/browser/chrome-library";

/**
 * A folder on the person's computer as Chrome hands it to the page, held in memory for the tests: folders and files, Chrome's
 * permission answers, and its errors by name (NotFoundError, TypeMismatchError). A file is written as Chrome writes it: into a
 * swap file that takes the file's place only on close().
 */

const missing = (name: string) => new DOMException(`"${name}" was not found.`, "NotFoundError");
const wrongKind = (name: string) => new DOMException(`"${name}" is not of the kind asked for.`, "TypeMismatchError");

export class FakeFile implements FileHandle {
  readonly kind = "file" as const;
  constructor(
    readonly name: string,
    public bytes: Uint8Array = new Uint8Array(),
    public lastModified = Date.UTC(2026, 11, 7, 12, 0, 0),
  ) {}

  async getFile(): Promise<File> {
    return new File([this.bytes as BlobPart], this.name, { lastModified: this.lastModified });
  }

  async createWritable(): Promise<Writable> {
    const chunks: Uint8Array[] = [];
    return {
      write: async (data) => {
        chunks.push(typeof data === "string" ? new TextEncoder().encode(data) : data);
      },
      close: async () => {
        const whole = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
        let at = 0;
        for (const chunk of chunks) {
          whole.set(chunk, at);
          at += chunk.byteLength;
        }
        this.bytes = whole;
        this.lastModified += 1000;
      },
      abort: async () => undefined,
    };
  }

  text(): string {
    return new TextDecoder().decode(this.bytes);
  }
}

export class FakeFolder implements FolderHandle {
  readonly kind = "directory" as const;
  readonly entries = new Map<string, FakeFolder | FakeFile>();
  /** What Chrome says now about permission to this folder, and what it answers when asked again. */
  permission: PermissionState = "granted";
  answerWhenAsked: PermissionState = "granted";
  /** The folder was moved, renamed or deleted, or its drive is out. */
  gone = false;

  constructor(readonly name: string) {}

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeFolder> {
    if (this.gone) throw missing(this.name);
    const entry = this.entries.get(name);
    if (entry instanceof FakeFile) throw wrongKind(name);
    if (entry) return entry;
    if (!options?.create) throw missing(name);
    const made = new FakeFolder(name);
    this.entries.set(name, made);
    return made;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFile> {
    if (this.gone) throw missing(this.name);
    const entry = this.entries.get(name);
    if (entry instanceof FakeFolder) throw wrongKind(name);
    if (entry) return entry;
    if (!options?.create) throw missing(name);
    const made = new FakeFile(name);
    this.entries.set(name, made);
    return made;
  }

  async *values(): AsyncGenerator<FakeFolder | FakeFile> {
    if (this.gone) throw missing(this.name);
    yield* [...this.entries.values()];
  }

  async isSameEntry(other: FolderHandle): Promise<boolean> {
    return other === this;
  }

  async resolve(other: FolderHandle): Promise<string[] | null> {
    if (other === this) return [];
    for (const entry of this.entries.values()) {
      if (!(entry instanceof FakeFolder)) continue;
      const below = await entry.resolve(other);
      if (below) return [entry.name, ...below];
    }
    return null;
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.entries.delete(name)) throw missing(name);
  }

  async queryPermission(): Promise<PermissionState> {
    return this.permission;
  }

  async requestPermission(): Promise<PermissionState> {
    this.permission = this.answerWhenAsked;
    return this.permission;
  }

  /** A folder below this one, made when missing: `folder("Images")`, `folder("video/shorts")`. */
  folder(path: string): FakeFolder {
    return path.split("/").reduce<FakeFolder>((here, part) => {
      const next = here.entries.get(part);
      if (next instanceof FakeFolder) return next;
      const made = new FakeFolder(part);
      here.entries.set(part, made);
      return made;
    }, this);
  }

  /** Puts a file at `path` ("Images/logo.png") with these bytes and this modified time. */
  put(path: string, bytes: Uint8Array | string, lastModified = Date.UTC(2026, 11, 7, 12, 0, 0)): FakeFile {
    const parts = path.split("/");
    const folder = parts.length > 1 ? this.folder(parts.slice(0, -1).join("/")) : this;
    const file = new FakeFile(parts.at(-1)!, typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes, lastModified);
    folder.entries.set(file.name, file);
    return file;
  }

  /** The file at `path`, or null. */
  at(path: string): FakeFile | null {
    const found = path.split("/").reduce<FakeFolder | FakeFile | undefined>(
      (here, part) => (here instanceof FakeFolder ? here.entries.get(part) : undefined),
      this,
    );
    return found instanceof FakeFile ? found : null;
  }
}
