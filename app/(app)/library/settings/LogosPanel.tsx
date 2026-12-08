"use client";

import { useState, useTransition } from "react";
import { chooseLogo, setLogosFolder } from "@/app/(app)/library/actions";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import type { GeekSocialApp, LibraryFile, LibraryLocation } from "@/lib/browser/app-bridge";
import { listLogosFolder } from "@/lib/browser/logo-files";
import { NO_FOLDER_WORDS, OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import { LOGO_COLOURS, type LogoColour, type WorkspaceLogo } from "@/lib/geekapi/library-types";

/** The kinds of file a logo may be, SVG first as Jeff prefers (7 Dec 2026). */
const LOGO_TYPES = ["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/avif"];

const WORDS: Record<LogoColour, { title: string; use: string; backdrop: string }> = {
  white: { title: "White", use: "on dark backgrounds: every Ad carries it", backdrop: "bg-navy" },
  black: { title: "Black", use: "on light backgrounds", backdrop: "bg-white border border-line" },
};

/** What the page says in a Geek-Social-v2 window built before it could open a folder inside the library. */
export const UPDATE_TO_CHOOSE_FOLDER_WORDS =
  "This copy of the Geek-Social-v2 app cannot choose a folder inside the library yet. Install the new one, or open this page in Google Chrome, to choose it.";

/**
 * The workspace's logos (plans/workflow-ready-to-test.md Step 2a, Phase D): first the folder of the library they are kept in, which the
 * person chooses (Jeff, 8 Dec 2026: "Change how the logo folder is chosen"; his is Images/Logos); then the white and the black, each a
 * file in that folder. Choosing one sends it to the media server the way the library sends any file, and GeekAPI keeps which it is.
 */
export function LogosPanel({ logos, location, logosFolder }: { logos: WorkspaceLogo[]; location: LibraryLocation | null; logosFolder: string | null }) {
  const host = useHost();
  return (
    <div className="space-y-5">
      <FolderRow host={host} location={location} logosFolder={logosFolder} />
      {LOGO_COLOURS.map((colour) => (
        <LogoRow
          key={colour}
          colour={colour}
          logo={logos.find((logo) => logo.colour === colour) ?? null}
          host={host}
          location={location}
          logosFolder={logosFolder}
        />
      ))}
    </div>
  );
}

/** "Logos folder": the folder inside the library the logos are kept in, and the button that opens the folder picker inside it. */
function FolderRow({ host, location, logosFolder }: { host: ReturnType<typeof useHost>; location: LibraryLocation | null; logosFolder: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const toast = useToast();
  const chooseFolder = host.kind === "app" ? host.app.library.chooseFolder : undefined;

  const choose = () => {
    if (!chooseFolder || !location) return;
    setError(null);
    startBusy(async () => {
      try {
        const answer = await chooseFolder(location);
        if (answer.kind === "cancelled") return;
        if (answer.kind === "refused") return setError(answer.why);
        const result = await setLogosFolder(answer.folder);
        if (!result.ok) return setError(result.error);
        toast.success(result.message ?? `Your logos folder is ${answer.folder}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  return (
    <section aria-label="Logos folder" className="space-y-2 border-b border-line pb-4">
      <p className="text-sm">
        <span className="font-semibold text-navy">Logos folder</span>:{" "}
        {logosFolder ? <span className="font-mono">{logosFolder}</span> : <span className="text-soft">not chosen yet</span>}
      </p>
      <p className="text-sm text-soft">The folder inside your library your logos are in. Your logos are chosen from it, and each account&apos;s logo files are made into it.</p>
      {host.kind === "app" && location && chooseFolder ? (
        <button type="button" className={buttonClass.secondary} onClick={choose} disabled={busy}>
          {busy ? "Choosing…" : logosFolder ? "Choose the Logos folder again" : "Choose the Logos folder"}
        </button>
      ) : null}
      {host.kind === "app" && location && !chooseFolder ? <Notice tone="info">{UPDATE_TO_CHOOSE_FOLDER_WORDS}</Notice> : null}
      {host.kind === "app" && !location ? <p className="text-sm text-soft">Choose your library&apos;s folder above first.</p> : null}
      {host.kind === "old-app" ? <Notice tone="info">{OLD_APP_WORDS}</Notice> : null}
      {host.kind === "browser" ? <p className="text-sm text-soft">{NO_FOLDER_WORDS}</p> : null}
      {error ? <ErrorNote message={error} /> : null}
    </section>
  );
}

function LogoRow({
  colour,
  logo,
  host,
  location,
  logosFolder,
}: {
  colour: LogoColour;
  logo: WorkspaceLogo | null;
  host: ReturnType<typeof useHost>;
  location: LibraryLocation | null;
  logosFolder: string | null;
}) {
  const words = WORDS[colour];
  return (
    <section aria-label={`${words.title} logo`} className="grid gap-3 sm:grid-cols-[12rem_1fr] sm:items-start">
      <div className={`flex h-24 items-center justify-center rounded-[3px] p-3 ${words.backdrop}`}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the logo is the person's own file, served by this site
          <img src={`/api/library/logos/${colour}?chosen=${encodeURIComponent(logo.chosenAt)}`} alt={`Your ${colour} logo`} className="max-h-full max-w-full" />
        ) : (
          <span className={colour === "white" ? "text-sm text-white/70" : "text-sm text-soft"}>None chosen</span>
        )}
      </div>
      <div className="space-y-2">
        <p className="text-sm">
          <span className="font-semibold text-navy">{words.title}</span>, {words.use}.
        </p>
        {logo ? (
          <p className="text-sm text-soft">
            <span className="font-mono">{logo.fileName}</span>, chosen <Time value={logo.chosenAt} />
          </p>
        ) : null}
        {host.kind === "app" && location && logosFolder ? <Chooser app={host.app} location={location} colour={colour} logosFolder={logosFolder} /> : null}
        {host.kind === "app" && location && !logosFolder ? <p className="text-sm text-soft">Choose your Logos folder above first.</p> : null}
        {host.kind === "app" && !location ? <p className="text-sm text-soft">Choose your library&apos;s folder above first.</p> : null}
        {host.kind === "old-app" ? <Notice tone="info">{OLD_APP_WORDS}</Notice> : null}
        {host.kind === "browser" ? <p className="text-sm text-soft">{NO_FOLDER_WORDS}</p> : null}
      </div>
    </section>
  );
}

function Chooser({ app, location, colour, logosFolder }: { app: GeekSocialApp; location: LibraryLocation; colour: LogoColour; logosFolder: string }) {
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const toast = useToast();

  const open = () => {
    setError(null);
    startBusy(async () => {
      try {
        const answer = await listLogosFolder(app.library, location, logosFolder);
        if (answer.kind === "missing") return setError(answer.why);
        const usable = answer.files.filter((file) => LOGO_TYPES.includes(file.type));
        usable.sort((a, b) => LOGO_TYPES.indexOf(a.type) - LOGO_TYPES.indexOf(b.type) || a.name.localeCompare(b.name));
        setFiles(usable);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const use = (file: LibraryFile) => {
    setError(null);
    startBusy(async () => {
      try {
        const chosen = await app.library.choose(location, file.id);
        if (chosen.kind !== "chosen") return chosen.kind === "refused" ? setError(chosen.why) : undefined;
        const reading = await askUploadTicket({ fileName: chosen.file.name, contentType: chosen.file.type, bytes: chosen.file.bytes, libraryName: file.libraryName });
        if (!reading.ok) return setError(reading.error);
        const sent = await app.upload(chosen.file.id, reading.ticket);
        if (sent.kind !== "uploaded") return setError(sent.why);
        const result = await chooseLogo({ colour, mediaId: sent.mediaId, fileName: chosen.file.name, contentType: chosen.file.type });
        if (!result.ok) return setError(result.error);
        toast.success(result.message ?? `Your ${colour} logo is chosen.`);
        setFiles(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  return (
    <div className="space-y-2">
      {files === null ? (
        <button type="button" className={buttonClass.secondary} onClick={open} disabled={busy}>
          {busy ? "Reading your library…" : "Choose from your library"}
        </button>
      ) : files.length === 0 ? (
        <Notice tone="info">
          {logosFolder} has no SVG, PNG, JPEG, WebP or AVIF file. Put your logo there, or choose another Logos folder above.
        </Notice>
      ) : (
        <ul className="divide-y divide-border rounded-[3px] border border-line">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="break-all text-sm">{file.libraryName}</span>
              <button type="button" className={buttonClass.secondary} onClick={() => use(file)} disabled={busy}>
                {busy ? "Sending…" : `Use as the ${colour} logo`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}
