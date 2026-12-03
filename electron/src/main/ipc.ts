import { z } from "zod";
import { CHANNEL, LINK_NAMES, type ChooseAnswer, type LinkName } from "../shared/desktop.ts";
import type { ChosenFiles } from "./chosen-file.ts";
import { isOurs } from "./screen.ts";
import type { SignIn } from "./sign-in.ts";
import type { Uploader } from "./uploader.ts";

/** Where a call came from. */
export interface Caller {
  senderFrame: { url: string; parent: unknown } | null;
}

export interface Parts {
  signIn: Pick<SignIn, "state" | "start" | "cancel" | "out">;
  files: Pick<ChosenFiles, "choose">;
  uploader: Pick<Uploader, "busy" | "start" | "cancel">;
  openLink: (name: LinkName) => Promise<void>;
}

export type Handle = (channel: string, handler: (event: Caller, ...values: unknown[]) => unknown) => void;

/** Whether a call came from the app's own window, and from no frame inside it. */
export function isOurWindow(caller: Caller): boolean {
  const frame = caller.senderFrame;
  return frame !== null && frame.parent === null && URL.canParse(frame.url) && isOurs(new URL(frame.url));
}

/** What the window may ask the main process. Each call is checked for who made it and for what it carries before anything is done. */
export function registerCalls(handle: Handle, parts: Parts): void {
  const on = <T extends z.ZodTuple>(channel: string, shape: T, work: (...values: z.output<T>) => unknown) =>
    handle(channel, (event, ...values) => {
      if (!isOurWindow(event)) throw new Error("This call did not come from the uploader's window.");
      const checked = shape.safeParse(values);
      if (!checked.success) throw new Error("This call carries something the uploader's window does not send.");
      return work(...checked.data);
    });
  const nothing = z.tuple([]);

  on(CHANNEL.signInState, nothing, () => parts.signIn.state);
  on(CHANNEL.signInStart, nothing, () => parts.signIn.start());
  on(CHANNEL.signInCancel, nothing, () => parts.signIn.cancel());
  on(CHANNEL.signOut, nothing, () => parts.signIn.out());
  on(CHANNEL.fileChoose, nothing, (): ChooseAnswer | Promise<ChooseAnswer> =>
    parts.uploader.busy ? { kind: "refused", why: "Wait for the upload to finish, or cancel it, before choosing another video." } : parts.files.choose(),
  );
  on(CHANNEL.uploadStart, z.tuple([z.uuid()]), (fileId) => parts.uploader.start(fileId));
  on(CHANNEL.uploadCancel, nothing, () => parts.uploader.cancel());
  on(CHANNEL.linkOpen, z.tuple([z.enum(LINK_NAMES)]), (name) => parts.openLink(name));
}
