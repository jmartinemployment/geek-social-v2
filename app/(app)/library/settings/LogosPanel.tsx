"use client";

import { useState, useTransition } from "react";
import { chooseLogo } from "@/app/(app)/library/actions";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import type { GeekSocialApp, LibraryFile, LibraryLocation } from "@/lib/browser/app-bridge";
import { NO_FOLDER_WORDS, OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import { LOGO_COLOURS, type LogoColour, type WorkspaceLogo } from "@/lib/geekapi/library-types";

/** The kinds of file a logo may be, SVG first as Jeff prefers (7 Dec 2026). */
const LOGO_TYPES = ["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/avif"];

const WORDS: Record<LogoColour, { title: string; use: string; backdrop: string }> = {
  white: { title: "White", use: "on dark backgrounds: every Ad carries it", backdrop: "bg-navy" },
  black: { title: "Black", use: "on light backgrounds", backdrop: "bg-white border border-line" },
};

/**
 * The workspace's logos (plans/workflow-ready-to-test.md Step 2a, Phase D): the white and the black, each a file in the library's
 * Logos folder. Choosing one sends it to the media server the way the library sends any file, and GeekAPI keeps which file it is.
 */
export function LogosPanel({ logos, location }: { logos: WorkspaceLogo[]; location: LibraryLocation | null }) {
  const host = useHost();
  return (
    <div className="space-y-5">
      {LOGO_COLOURS.map((colour) => (
        <LogoRow key={colour} colour={colour} logo={logos.find((logo) => logo.colour === colour) ?? null} host={host} location={location} />
      ))}
    </div>
  );
}

function LogoRow({
  colour,
  logo,
  host,
  location,
}: {
  colour: LogoColour;
  logo: WorkspaceLogo | null;
  host: ReturnType<typeof useHost>;
  location: LibraryLocation | null;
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
        {host.kind === "app" && location ? <Chooser app={host.app} location={location} colour={colour} /> : null}
        {host.kind === "app" && !location ? <p className="text-sm text-soft">Choose your library&apos;s folder above first.</p> : null}
        {host.kind === "old-app" ? <Notice tone="info">{OLD_APP_WORDS}</Notice> : null}
        {host.kind === "browser" ? <p className="text-sm text-soft">{NO_FOLDER_WORDS}</p> : null}
      </div>
    </section>
  );
}

function Chooser({ app, location, colour }: { app: GeekSocialApp; location: LibraryLocation; colour: LogoColour }) {
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const toast = useToast();

  const open = () => {
    setError(null);
    startBusy(async () => {
      try {
        const answer = await app.library.list(location, "Logos");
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
        <Notice tone="info">The Logos folder in your library has no SVG, PNG, JPEG, WebP or AVIF file yet. Put your logo there, then choose again.</Notice>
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
