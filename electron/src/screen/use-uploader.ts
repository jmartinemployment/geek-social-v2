import { useCallback, useEffect, useState } from "react";
import type { ChosenFile, SignInState, UploadOutcome, UploadProgress, UploaderApi } from "../shared/desktop.ts";
import { errorWords } from "./words.ts";

export function useSignIn(signIn: UploaderApi["signIn"]): { state: SignInState | null; failure: string | null } {
  const [state, setState] = useState<SignInState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let told = false;
    const stop = signIn.onChanged((now) => {
      told = true;
      setState(now);
    });
    // Something said meanwhile is newer than the answer to this.
    signIn.state().then(
      (now) => (told ? undefined : setState(now)),
      (err: unknown) => setFailure(errorWords(err)),
    );
    return stop;
  }, [signIn]);
  return { state, failure };
}

export interface UploadView {
  file: ChosenFile | null;
  choosing: boolean;
  running: boolean;
  progress: UploadProgress | null;
  outcome: UploadOutcome | null;
  /** Why the last choice, or the last call, was refused. */
  refusal: string | null;
}

const NOTHING_YET: UploadView = { file: null, choosing: false, running: false, progress: null, outcome: null, refusal: null };

/** The one upload, as the window sees it. Choosing a video starts its upload. */
export function useUpload(api: UploaderApi) {
  const [view, setView] = useState<UploadView>(NOTHING_YET);

  useEffect(() => api.upload.onProgress((progress) => setView((now) => (now.running ? { ...now, progress } : now))), [api]);

  const run = useCallback(
    (file: ChosenFile) => {
      setView((now) => ({ ...now, file, choosing: false, running: true, progress: null, outcome: null, refusal: null }));
      api.upload.start(file.id).then(
        (outcome) => setView((now) => ({ ...now, running: false, progress: null, outcome })),
        // A call that failed is an upload that failed, with its reason; it is never taken for one that finished.
        (err: unknown) => setView((now) => ({ ...now, running: false, progress: null, outcome: { kind: "failed", why: errorWords(err) } })),
      );
    },
    [api],
  );

  const choose = useCallback(() => {
    setView((now) => ({ ...now, choosing: true, refusal: null }));
    api.file.choose().then(
      (answer) => {
        if (answer.kind === "chosen") return run(answer.file);
        setView((now) => ({ ...now, choosing: false, refusal: answer.kind === "refused" ? answer.why : null }));
      },
      (err: unknown) => setView((now) => ({ ...now, choosing: false, refusal: errorWords(err) })),
    );
  }, [api, run]);

  const again = useCallback(() => {
    if (view.file) run(view.file);
  }, [run, view.file]);

  const cancel = useCallback(() => {
    api.upload.cancel().catch((err: unknown) => setView((now) => ({ ...now, refusal: `Cancel did not reach the uploader: ${errorWords(err)}` })));
  }, [api]);

  return { view, choose, again, cancel };
}
