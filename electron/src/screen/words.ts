import type { UploadOutcome, UploadProgress } from "../shared/desktop.ts";
import { sizeWords } from "../shared/words.ts";

/** The outcome line. Only an upload the media server answered 201 for is said to be uploaded. */
export function outcomeWords(outcome: UploadOutcome): string {
  switch (outcome.kind) {
    case "uploaded":
      return `Uploaded. ${outcome.name} (${sizeWords(outcome.bytes)}) is on the media server, and appears on Uploads in Geek-Social-v2.`;
    case "failed":
      return `Upload failed: ${outcome.why}`;
    case "cancelled":
      return `Not uploaded: ${outcome.why}`;
  }
}

/** How far an upload has got. None of these says it is uploaded, the last one included. */
export function progressWords(progress: UploadProgress | null): string {
  if (progress === null) return "Starting the upload.";
  switch (progress.phase) {
    case "asking":
      return "Asking GeekAPI for an upload ticket.";
    case "waiting":
      return "Waiting for the media server to accept the file.";
    case "sending":
      return `Sending: ${progress.percent}%`;
    case "confirming":
      return "Every byte is sent. Waiting for the media server to say it stored the file.";
  }
}

/** The percent the progress bar shows, or null while there is no telling how far it has got. */
export function percentOf(progress: UploadProgress | null): number | null {
  if (progress?.phase === "sending") return progress.percent;
  return progress?.phase === "confirming" ? 100 : null;
}

/** What a call to the main process failed with, without the words Electron puts around it. */
export function errorWords(err: unknown): string {
  const words = err instanceof Error ? err.message : String(err);
  return words.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, "");
}
