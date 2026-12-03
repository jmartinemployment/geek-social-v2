import { randomUUID } from "node:crypto";
import { stat as statFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { ChooseAnswer, VideoType } from "../shared/desktop.ts";
import { sizeWords } from "../shared/words.ts";
import { codeOf } from "./json-file.ts";

/** The most one upload may be, as GeekAPI and the media server both count it. */
export const MAX_UPLOAD_BYTES = 10_000_000_000;
/** The longest file name GeekAPI takes, counted as it counts it. */
export const MAX_NAME_CHARACTERS = 255;

const TYPES: Readonly<Record<string, VideoType>> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

/** The endings the file picker offers. */
export const VIDEO_EXTENSIONS = Object.keys(TYPES).map((ending) => ending.slice(1));

/** What the main process knows of the chosen file. Its path never leaves the main process. */
export interface Chosen {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly bytes: number;
  readonly type: VideoType;
  readonly modifiedMs: number;
}

export interface FileFacts {
  size: number;
  mtimeMs: number;
  isFile: () => boolean;
}

export interface ChosenFilesOptions {
  /** Shows the system's file picker. Null when the person chose nothing. */
  ask: () => Promise<string | null>;
  stat?: (path: string) => Promise<FileFacts>;
  newId?: () => string;
}

/**
 * The video the person chose, held in the main process. The window is given an id made up here, the file's name, its size and
 * its type, and never where the file is. Choosing another replaces it.
 */
export class ChosenFiles {
  readonly #options: ChosenFilesOptions;
  #chosen: Chosen | null = null;

  constructor(options: ChosenFilesOptions) {
    this.#options = options;
  }

  async choose(): Promise<ChooseAnswer> {
    const path = await this.#options.ask();
    if (path === null) return { kind: "cancelled" };
    let facts: FileFacts;
    try {
      facts = await (this.#options.stat ?? statFile)(path);
    } catch (err) {
      return { kind: "refused", why: `That file could not be read (${codeOf(err)}).` };
    }
    const checked = checkVideo(path, facts);
    if (checked.kind === "refused") return checked;
    const chosen: Chosen = { id: (this.#options.newId ?? randomUUID)(), path, modifiedMs: facts.mtimeMs, ...checked.file };
    this.#chosen = chosen;
    return { kind: "chosen", file: { id: chosen.id, name: chosen.name, bytes: chosen.bytes, type: chosen.type } };
  }

  /** The chosen file, by the id the window was given. Null when that is not the file chosen now. */
  get(id: string): Chosen | null {
    return this.#chosen?.id === id ? this.#chosen : null;
  }
}

/** Whether a file is one the media server takes, said as what is wrong with it when it is not. */
export function checkVideo(path: string, facts: FileFacts): { kind: "ok"; file: { name: string; bytes: number; type: VideoType } } | { kind: "refused"; why: string } {
  const name = basename(path);
  if (!facts.isFile()) return { kind: "refused", why: `"${name}" is not a file.` };
  const type = TYPES[extname(name).toLowerCase()];
  if (!type) return { kind: "refused", why: "Only .mp4, .m4v, .mov and .webm videos can be uploaded." };
  // UTF-16 code units, as GeekAPI counts a name.
  if (name.length > MAX_NAME_CHARACTERS) return { kind: "refused", why: `The file's name is longer than ${MAX_NAME_CHARACTERS} characters. Rename it, then choose it again.` };
  if (/\p{Cc}/u.test(name)) return { kind: "refused", why: "The file's name has a control character in it. Rename it, then choose it again." };
  if (facts.size === 0) return { kind: "refused", why: `"${name}" is empty.` };
  if (facts.size > MAX_UPLOAD_BYTES) return { kind: "refused", why: `"${name}" is ${sizeWords(facts.size)}; one upload is at most ${sizeWords(MAX_UPLOAD_BYTES)}.` };
  return { kind: "ok", file: { name, bytes: facts.size, type } };
}
