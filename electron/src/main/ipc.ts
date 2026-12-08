import { z } from "zod";
import { CHANNEL, type ChooseAnswer } from "../shared/desktop.ts";
import type { ChosenFiles } from "./chosen-file.ts";
import { fileIdShape, libraryFolderShape, locationShape, saveRequestShape, writeRequestShape, type Library } from "./library.ts";
import { ticketShape } from "./ticket.ts";
import type { Uploader } from "./uploader.ts";

/** Where a call came from. */
export interface Caller {
  senderFrame: { url: string; parent: unknown } | null;
}

export interface Parts {
  /** The website's origin: the only page whose calls are heard. */
  website: string;
  files: Pick<ChosenFiles, "choose">;
  uploader: Pick<Uploader, "busy" | "start" | "cancel">;
  library: Pick<Library, "chooseLocation" | "check" | "list" | "choose" | "save" | "write" | "chooseFolder" | "watch" | "unwatch">;
}

export type Handle = (channel: string, handler: (event: Caller, ...values: unknown[]) => unknown) => void;

/** Whether a call came from the window's main frame while it shows the website. GeekOAuth's pages, and any frame inside a page, are not. */
export function isWebsite(caller: Caller, website: string): boolean {
  const frame = caller.senderFrame;
  return frame !== null && frame.parent === null && URL.canParse(frame.url) && new URL(frame.url).origin === website;
}

const BUSY: ChooseAnswer = { kind: "refused", why: "Wait for the upload to finish, or cancel it, before choosing another file." };

/** What the website may ask the main process. Each call is checked for who made it and for what it carries before anything is done. */
export function registerCalls(handle: Handle, parts: Parts): void {
  const on = <T extends z.ZodTuple>(channel: string, shape: T, work: (...values: z.output<T>) => unknown) =>
    handle(channel, (event, ...values) => {
      if (!isWebsite(event, parts.website)) throw new Error("This call did not come from the Geek-Social-v2 website.");
      const checked = shape.safeParse(values);
      if (!checked.success) throw new Error("This call carries something the Geek-Social-v2 website does not send.");
      return work(...checked.data);
    });
  const nothing = z.tuple([]);
  const { library } = parts;

  on(CHANNEL.fileChoose, nothing, (): ChooseAnswer | Promise<ChooseAnswer> => (parts.uploader.busy ? BUSY : parts.files.choose()));
  on(CHANNEL.uploadStart, z.tuple([z.uuid(), ticketShape]), (fileId, ticket) => parts.uploader.start(fileId, ticket));
  on(CHANNEL.uploadCancel, nothing, () => parts.uploader.cancel());

  on(CHANNEL.libraryChooseLocation, nothing, () => library.chooseLocation());
  on(CHANNEL.libraryCheck, z.tuple([locationShape]), (location) => library.check(location));
  on(CHANNEL.libraryList, z.tuple([locationShape, libraryFolderShape]), (location, folder) => library.list(location, folder));
  on(CHANNEL.libraryChoose, z.tuple([locationShape, fileIdShape]), (location, fileId): ChooseAnswer | Promise<ChooseAnswer> =>
    parts.uploader.busy ? BUSY : library.choose(location, fileId),
  );
  on(CHANNEL.librarySave, z.tuple([locationShape, saveRequestShape]), (location, request) => library.save(location, request));
  on(CHANNEL.libraryWrite, z.tuple([locationShape, writeRequestShape]), (location, request) => library.write(location, request));
  on(CHANNEL.libraryChooseFolder, z.tuple([locationShape]), (location) => library.chooseFolder(location));
  on(CHANNEL.libraryWatch, z.tuple([z.uuid(), locationShape]), (watchId, location) => library.watch(watchId, location));
  on(CHANNEL.libraryUnwatch, z.tuple([z.uuid()]), (watchId) => library.unwatch(watchId));
}
