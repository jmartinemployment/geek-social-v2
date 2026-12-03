import { z } from "zod";
import { VIDEO_TYPES, type UploadTicket } from "@/lib/upload/ticket";

/**
 * The Geek-Social-v2 app: a window that shows this website and sends a chosen video to the media server. Inside it, the page has
 * `window.geekSocialApp`; in an ordinary browser it does not, and there is no upload. What the app answers is checked here before
 * the page reads any of it.
 */

const chosenFile = z.object({ id: z.uuid(), name: z.string().min(1), bytes: z.number().int().positive(), type: z.enum(VIDEO_TYPES) });
const chooseAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chosen"), file: chosenFile }),
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("refused"), why: z.string().min(1) }),
]);
const outcome = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("uploaded"), mediaId: z.uuid(), name: z.string(), bytes: z.number().int().positive() }),
  z.object({ kind: z.literal("failed"), why: z.string().min(1) }),
  z.object({ kind: z.literal("cancelled"), why: z.string().min(1) }),
]);
const progress = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("waiting") }),
  z.object({ phase: z.literal("sending"), percent: z.number().int().min(0).max(100) }),
  z.object({ phase: z.literal("confirming") }),
]);

export type ChosenFile = z.output<typeof chosenFile>;
export type ChooseAnswer = z.output<typeof chooseAnswer>;
export type UploadOutcome = z.output<typeof outcome>;
/** "unreadable" is a report from the app this page could not read; the upload itself goes on and ends with its outcome. */
export type UploadProgress = z.output<typeof progress> | { phase: "unreadable" };

/** What the app exposes, as its preload declares it. */
interface ExposedApp {
  chooseVideo: () => Promise<unknown>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<unknown>;
  cancel: () => Promise<void>;
  onProgress: (listener: (progress: unknown) => void) => () => void;
}

export interface GeekSocialApp {
  chooseVideo: () => Promise<ChooseAnswer>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<UploadOutcome>;
  cancel: () => Promise<void>;
  /** Hears each change in the upload's progress. The function it returns stops the listening. */
  onProgress: (listener: (progress: UploadProgress) => void) => () => void;
}

/** The app said something this page cannot read. */
export class AppAnswerError extends Error {
  constructor(what: string) {
    super(`The Geek-Social-v2 app answered ${what} in a form this page cannot read. Update the app, then try again.`);
    this.name = "AppAnswerError";
  }
}

function isExposed(value: unknown): value is ExposedApp {
  if (value === null || typeof value !== "object") return false;
  const app = value as Record<string, unknown>;
  return ["chooseVideo", "upload", "cancel", "onProgress"].every((name) => typeof app[name] === "function");
}

function read<T>(shape: z.ZodType<T>, value: unknown, what: string): T {
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new AppAnswerError(what);
  return parsed.data;
}

/** The app this page is shown in, or null in an ordinary browser. */
export function findApp(scope: { geekSocialApp?: unknown } | undefined): GeekSocialApp | null {
  const exposed = scope?.geekSocialApp;
  if (!isExposed(exposed)) return null;
  return {
    chooseVideo: async () => read(chooseAnswer, await exposed.chooseVideo(), "the file choice"),
    upload: async (fileId, ticket) => read(outcome, await exposed.upload(fileId, ticket), "the upload"),
    cancel: () => exposed.cancel(),
    onProgress: (listener) =>
      exposed.onProgress((value) => {
        const parsed = progress.safeParse(value);
        listener(parsed.success ? parsed.data : { phase: "unreadable" });
      }),
  };
}
