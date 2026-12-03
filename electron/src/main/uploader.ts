import { createReadStream } from "node:fs";
import { stat as statFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import type { UploadOutcome, UploadProgress } from "../shared/desktop.ts";
import type { ChosenFiles, FileFacts } from "./chosen-file.ts";
import { CancelledError, GeekApiError, type TokenRequest, type UploadTicket } from "./geekapi.ts";
import { codeOf } from "./json-file.ts";
import { sendFile, type SendOrder, type SendResult } from "./media-upload.ts";

export interface UploaderOptions {
  files: Pick<ChosenFiles, "get">;
  /** GeekAPI's upload-token call, made as the signed-in person. */
  askForTicket: (file: TokenRequest, cancelled: AbortSignal) => Promise<UploadTicket>;
  progress: (now: UploadProgress) => void;
  /** Keeps the computer from sleeping while something is done. */
  awake: <T>(work: () => Promise<T>) => Promise<T>;
  send?: (order: SendOrder) => Promise<SendResult>;
  stat?: (path: string) => Promise<FileFacts>;
  read?: (path: string) => Readable;
}

/**
 * The one upload. Another cannot start until it has its outcome. The ticket GeekAPI gives, its token and its address stay here:
 * the window is told how far it has got and, at the end, whether the media server stored the file.
 */
export class Uploader {
  readonly #options: UploaderOptions;
  #running: AbortController | null = null;

  constructor(options: UploaderOptions) {
    this.#options = options;
  }

  get busy(): boolean {
    return this.#running !== null;
  }

  async start(fileId: string): Promise<UploadOutcome> {
    if (this.#running) return { kind: "failed", why: "Another upload is under way. Wait for it to finish, or cancel it." };
    const running = new AbortController();
    this.#running = running;
    try {
      return await this.#options.awake(() => this.#run(fileId, running.signal));
    } finally {
      this.#running = null;
    }
  }

  cancel(): void {
    this.#running?.abort();
  }

  async #run(fileId: string, signal: AbortSignal): Promise<UploadOutcome> {
    const file = this.#options.files.get(fileId);
    if (!file) return { kind: "failed", why: "That is not the file chosen now. Choose it again." };
    let now: FileFacts;
    try {
      now = await (this.#options.stat ?? statFile)(file.path);
    } catch (err) {
      return { kind: "failed", why: `The file could not be read (${codeOf(err)}), so it was not uploaded.` };
    }
    if (now.size !== file.bytes || now.mtimeMs !== file.modifiedMs) return { kind: "failed", why: "The file changed after you chose it, so it was not uploaded. Choose it again." };
    if (signal.aborted) return { kind: "cancelled", why: "The upload was cancelled before anything was sent." };

    this.#options.progress({ phase: "asking" });
    let ticket: UploadTicket;
    try {
      ticket = await this.#options.askForTicket({ fileName: file.name, contentType: file.type, bytes: file.bytes }, signal);
    } catch (err) {
      if (err instanceof CancelledError) return { kind: "cancelled", why: err.message };
      if (err instanceof GeekApiError) return { kind: "failed", why: err.message };
      throw err;
    }

    const read = this.#options.read ?? ((path: string) => createReadStream(path));
    const result = await (this.#options.send ?? sendFile)({
      uploadUrl: ticket.uploadUrl,
      token: ticket.token,
      mediaId: ticket.mediaId,
      source: { size: file.bytes, type: file.type, read: () => read(file.path) },
      progress: this.#options.progress,
      signal,
    });
    return result.kind === "stored" ? { kind: "uploaded", name: file.name, bytes: result.bytes } : result;
  }
}
