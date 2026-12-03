import { createReadStream } from "node:fs";
import { stat as statFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import type { UploadOutcome, UploadProgress, UploadTicket } from "../shared/desktop.ts";
import type { ChosenFiles, FileFacts } from "./chosen-file.ts";
import { codeOf } from "./errors.ts";
import { sendFile, type SendOrder, type SendResult } from "./media-upload.ts";
import { ticketProblem } from "./ticket.ts";

export interface UploaderOptions {
  files: Pick<ChosenFiles, "get">;
  progress: (now: UploadProgress) => void;
  /** Keeps the computer from sleeping while something is done. */
  awake: <T>(work: () => Promise<T>) => Promise<T>;
  send?: (order: SendOrder) => Promise<SendResult>;
  stat?: (path: string) => Promise<FileFacts>;
  read?: (path: string) => Readable;
}

/**
 * The one upload. A second start while one runs is refused, and the one running is left exactly as it was: its file, its ticket,
 * its cancel and the computer kept awake for it. The computer is kept awake only inside a start that runs, so a refused start
 * takes nothing. The ticket the website hands over is checked before anything is sent: it must name the media server's upload
 * address and cover every byte of the chosen file.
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

  async start(fileId: string, ticket: UploadTicket): Promise<UploadOutcome> {
    if (this.#running) return { kind: "failed", why: "Another upload is under way. Wait for it to finish, or cancel it." };
    const running = new AbortController();
    this.#running = running;
    try {
      return await this.#options.awake(() => this.#run(fileId, ticket, running.signal));
    } finally {
      this.#running = null;
    }
  }

  /** Stops the upload under way. With none under way, it does nothing. */
  cancel(): void {
    this.#running?.abort();
  }

  async #run(fileId: string, ticket: UploadTicket, signal: AbortSignal): Promise<UploadOutcome> {
    const file = this.#options.files.get(fileId);
    if (!file) return { kind: "failed", why: "That is not the file chosen now. Choose it again." };
    const problem = ticketProblem(ticket, file.bytes);
    if (problem) return { kind: "failed", why: problem };
    let now: FileFacts;
    try {
      now = await (this.#options.stat ?? statFile)(file.path);
    } catch (err) {
      return { kind: "failed", why: `The file could not be read (${codeOf(err)}), so it was not uploaded.` };
    }
    if (now.size !== file.bytes || now.mtimeMs !== file.modifiedMs) return { kind: "failed", why: "The file changed after you chose it, so it was not uploaded. Choose it again." };
    if (signal.aborted) return { kind: "cancelled", why: "The upload was cancelled before anything was sent." };

    const read = this.#options.read ?? ((path: string) => createReadStream(path));
    const result = await (this.#options.send ?? sendFile)({
      uploadUrl: ticket.uploadUrl,
      token: ticket.token,
      mediaId: ticket.mediaId,
      source: { size: file.bytes, type: file.type, read: () => read(file.path) },
      progress: this.#options.progress,
      signal,
    });
    return result.kind === "stored" ? { kind: "uploaded", mediaId: result.mediaId, name: file.name, bytes: result.bytes } : result;
  }
}
