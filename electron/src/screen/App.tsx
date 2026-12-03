import { useState } from "react";
import type { SignInState, UploaderApi } from "../shared/desktop.ts";
import { sizeWords } from "../shared/words.ts";
import { useSignIn, useUpload } from "./use-uploader.ts";
import { errorWords, outcomeWords, percentOf, progressWords } from "./words.ts";

export function App({ uploader }: { uploader: UploaderApi }) {
  const signIn = useSignIn(uploader.signIn);
  const upload = useUpload(uploader);
  const signedIn = signIn.state?.kind === "signed-in";
  return (
    <main className="page">
      <header className="top">
        <h1>Geek-Social-v2 Uploader</h1>
      </header>
      <section className="card" aria-label="Signing in">
        {signIn.failure ? <p className="note bad">The sign-in could not be read: {signIn.failure}</p> : null}
        {signIn.state ? <SignInPanel api={uploader.signIn} state={signIn.state} uploading={upload.view.running} /> : <p className="quiet">Reading your sign-in.</p>}
      </section>
      {signedIn || upload.view.running || upload.view.outcome ? <UploadPanel uploader={uploader} upload={upload} signedIn={signedIn} /> : null}
    </main>
  );
}

function SignInPanel({ api, state, uploading }: { api: UploaderApi["signIn"]; state: SignInState; uploading: boolean }) {
  const [refusal, setRefusal] = useState<string | null>(null);
  const start = () => {
    setRefusal(null);
    api.start().then(
      (answer) => setRefusal(answer.kind === "refused" ? answer.why : null),
      (err: unknown) => setRefusal(errorWords(err)),
    );
  };
  const said = (call: () => Promise<void>) => () => {
    setRefusal(null);
    call().catch((err: unknown) => setRefusal(errorWords(err)));
  };
  const refused = refusal ? <p className="note bad">{refusal}</p> : null;

  if (state.kind === "waiting") {
    return (
      <>
        <p>Your browser is open. Sign in there, then come back here.</p>
        {refused}
        <div className="actions">
          <button type="button" className="secondary" onClick={said(api.cancel)}>
            Stop
          </button>
        </div>
      </>
    );
  }
  if (state.kind === "signed-in") {
    return (
      <>
        {state.name ? (
          <p>
            Signed in as <strong>{state.name}</strong>.
          </p>
        ) : (
          <p>Signed in. GeekOAuth gave no name for this sign-in.</p>
        )}
        {state.warning ? <p className="note warn">{state.warning}</p> : null}
        {refused}
        <div className="actions">
          <button type="button" className="secondary" disabled={uploading} onClick={said(api.out)}>
            Sign out
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      {state.why ? <p className={`note ${state.kind === "locked" ? "bad" : "warn"}`}>{state.why}</p> : null}
      <p>Your browser opens, and you sign in there. The uploader never sees your password.</p>
      {refused}
      <div className="actions">
        <button type="button" className="primary" onClick={start}>
          Sign in
        </button>
      </div>
    </>
  );
}

function UploadPanel({ uploader, upload, signedIn }: { uploader: UploaderApi; upload: ReturnType<typeof useUpload>; signedIn: boolean }) {
  const { view, choose, again, cancel } = upload;
  const [linkFailure, setLinkFailure] = useState<string | null>(null);
  const percent = percentOf(view.progress);
  const openUploads = () => {
    setLinkFailure(null);
    uploader.openLink("uploads").catch((err: unknown) => setLinkFailure(`Uploads could not be opened: ${errorWords(err)}`));
  };
  return (
    <section className="card" aria-label="Uploading a video">
      <div className="actions">
        <button type="button" className="primary" disabled={!signedIn || view.running || view.choosing} onClick={choose}>
          Choose a video
        </button>
      </div>
      {view.refusal ? <p className="note bad">{view.refusal}</p> : null}
      {view.file ? (
        <p className="file">
          <span className="name">{view.file.name}</span>
          <span className="size">{sizeWords(view.file.bytes)}</span>
        </p>
      ) : null}
      {view.running ? (
        <div className="progress">
          <progress max={100} value={percent ?? undefined} aria-label="Upload progress" />
          <p className="quiet" aria-live="polite">
            {progressWords(view.progress)}
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {view.outcome ? (
        <div className={`outcome ${view.outcome.kind === "uploaded" ? "good" : "bad"}`} role={view.outcome.kind === "uploaded" ? "status" : "alert"}>
          <p>{outcomeWords(view.outcome)}</p>
          <div className="actions">
            {view.outcome.kind === "uploaded" ? (
              <button type="button" className="secondary" onClick={openUploads}>
                Open Uploads in my browser
              </button>
            ) : (
              <button type="button" className="secondary" disabled={!signedIn || view.file === null} onClick={again}>
                Try again
              </button>
            )}
          </div>
          {linkFailure ? <p className="note bad">{linkFailure}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
