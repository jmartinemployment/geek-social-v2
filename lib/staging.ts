import type { MediaDraftUse, MediaPostUse, MediaRunUse, StagedMediaUse } from "@/lib/geekapi/runs/types";

/** One reason a file is still on the media server, as the Media Server page says it. */
export type KeptReason =
  | { kind: "no-record" }
  | { kind: "not-saved" }
  | { kind: "run"; run: MediaRunUse }
  | { kind: "draft"; draft: MediaDraftUse }
  | { kind: "post"; post: MediaPostUse }
  | { kind: "logo"; colour: string }
  | { kind: "never-used" }
  | { kind: "nothing-needs-it" };

export interface StagingState {
  inLibrary: boolean;
  /** Every reason the file is kept, in the order the page says them. Never empty. */
  reasons: KeptReason[];
  /** Whether GeekAPI deletes it when the person asks: only a file in the Media Library that nothing needs. */
  deletable: boolean;
}

/**
 * Why one file is still on staging, from GeekAPI's answer for it (`GET …/media/staged`), which its staging rule decides by too. A file
 * GeekAPI has no record of is said as that, never guessed to be in the library. A file not yet saved says so first; then each run,
 * draft and post that still needs it; and a saved file nothing needs says whether anything has used it at all.
 */
export function stagingState(use: StagedMediaUse | undefined): StagingState {
  if (!use) return { inLibrary: false, reasons: [{ kind: "no-record" }], deletable: false };

  const inLibrary = use.libraryName !== null;
  const needs: KeptReason[] = [
    ...use.runs.map((run) => ({ kind: "run" as const, run })),
    ...use.drafts.map((draft) => ({ kind: "draft" as const, draft })),
    ...use.posts.map((post) => ({ kind: "post" as const, post })),
    ...(use.logos ?? []).map((colour) => ({ kind: "logo" as const, colour })),
  ];
  const reasons: KeptReason[] = [...(inLibrary ? [] : [{ kind: "not-saved" as const }]), ...needs];
  if (inLibrary && needs.length === 0) reasons.push(use.used ? { kind: "nothing-needs-it" } : { kind: "never-used" });
  return { inLibrary, reasons, deletable: inLibrary && needs.length === 0 };
}
