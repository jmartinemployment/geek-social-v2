"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass } from "@/components/ui";
import type { GeekSocialApp, LibraryLocation } from "@/lib/browser/app-bridge";
import { drawLogoFile, listLogosFolder, logoFilesWanted, type LogoFile } from "@/lib/browser/logo-files";
import { NO_FOLDER_WORDS, OLD_APP_WORDS, useHost } from "@/lib/browser/use-app";
import { LOGO_COLOURS, type AccountRule, type LogoColour, type WorkspaceLogo } from "@/lib/geekapi/library-types";

/** What the page says in a Geek-Social-v2 window built before it could write files it made. */
export const UPDATE_TO_MAKE_WORDS =
  "This copy of the Geek-Social-v2 app cannot make logo files yet. Install the new one, or open this page in Google Chrome, to make them.";

type Listing = { kind: "reading" } | { kind: "missing"; why: string } | { kind: "listed"; names: ReadonlySet<string> };

/**
 * Each account's logo files (plans/workflow-ready-to-test.md Step 2a, Phase E): the chosen logos at the size and in the format each
 * kind of account takes, as the Accounts page's rules say. Which are beside the logos (Logos or Images/Logos) and which are missing, and the
 * missing ones made here, from the chosen logo, and written into Logos.
 */
export function AccountLogoFiles({
  logos,
  rules,
  location,
  logosFolder,
}: {
  logos: WorkspaceLogo[];
  rules: AccountRule[];
  location: LibraryLocation | null;
  logosFolder: string | null;
}) {
  const host = useHost();
  const colours = LOGO_COLOURS.filter((colour) => logos.some((logo) => logo.colour === colour));
  if (colours.length === 0) return <p className="text-sm text-soft">Choose your white or black logo above first: these files are made from it.</p>;
  if (host.kind === "old-app") return <Notice tone="info">{OLD_APP_WORDS}</Notice>;
  if (host.kind === "browser") return <p className="text-sm text-soft">{NO_FOLDER_WORDS}</p>;
  if (!location) return <p className="text-sm text-soft">Choose your library&apos;s folder above first.</p>;
  if (!logosFolder) return <p className="text-sm text-soft">Choose your Logos folder above first: these files are made into it.</p>;
  return <Files app={host.app} location={location} folder={logosFolder} logos={logos} wanted={logoFilesWanted(rules, colours)} />;
}

function Files({
  app,
  location,
  folder,
  logos,
  wanted,
}: {
  app: GeekSocialApp;
  location: LibraryLocation;
  folder: string;
  logos: WorkspaceLogo[];
  wanted: LogoFile[];
}) {
  const [listing, setListing] = useState<Listing>({ kind: "reading" });
  const [error, setError] = useState<string | null>(null);
  const [reads, setReads] = useState(0);
  const [making, startMaking] = useTransition();
  const toast = useToast();

  const load = useCallback(async (): Promise<Listing> => {
    const answer = await listLogosFolder(app.library, location, folder);
    if (answer.kind === "missing") return answer;
    return { kind: "listed", names: new Set(answer.files.map((file) => file.libraryName.toLowerCase())) };
  }, [app, location, folder]);

  useEffect(() => {
    let live = true;
    const read = () =>
      load().then(
        (next) => live && setListing(next),
        (err: unknown) => live && setError(err instanceof Error ? err.message : String(err)),
      );
    void read();
    const stop = app.library.onChange(location, () => void read());
    return () => {
      live = false;
      stop();
    };
  }, [app, location, load, reads]);

  if (listing.kind === "reading") return <p className="text-sm text-soft">Reading your library…</p>;
  if (listing.kind === "missing") return <Notice tone="info">{listing.why}</Notice>;

  const isThere = (file: LogoFile) => listing.names.has(`${folder}/${file.name}`.toLowerCase());
  const missing = wanted.filter((file) => !isThere(file));
  const write = app.library.write;

  const make = () => {
    if (!write) return;
    setError(null);
    startMaking(async () => {
      const sources = new Map<LogoColour, Blob>();
      let made = 0;
      try {
        for (const file of missing) {
          let source = sources.get(file.colour);
          if (!source) {
            const logo = logos.find((chosen) => chosen.colour === file.colour)!;
            const response = await fetch(`/api/library/logos/${file.colour}?chosen=${encodeURIComponent(logo.chosenAt)}`, { cache: "no-store" });
            if (!response.ok) throw new Error(`Your ${file.colour} logo could not be read (HTTP ${response.status}).`);
            source = await response.blob();
            sources.set(file.colour, source);
          }
          const bytes = await drawLogoFile(source, file);
          const written = await write(location, { folder, name: file.name, contentType: file.format === "png" ? "image/png" : "image/jpeg", bytes });
          if (written.kind !== "saved") throw new Error(`${file.name} was not saved: ${written.why}`);
          made += 1;
        }
        toast.success(made === 1 ? `Made 1 logo file in ${folder}.` : `Made ${made} logo files in ${folder}.`);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        setError(made > 0 ? `Made ${made} of ${missing.length}. ${why}` : why);
      } finally {
        setReads((count) => count + 1);
      }
    });
  };

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-[3px] border border-line">
        {wanted.map((file) => (
          <li key={file.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="break-all font-mono">
              {folder}/{file.name}
            </span>
            <span className={isThere(file) ? "text-navy" : "text-soft"}>{isThere(file) ? "In your library" : "Missing"}</span>
          </li>
        ))}
      </ul>
      {missing.length === 0 ? (
        <p className="text-sm text-soft">Every account&apos;s logo file is in your library.</p>
      ) : write ? (
        <button type="button" className={buttonClass.primary} onClick={make} disabled={making}>
          {making ? "Making…" : missing.length === 1 ? "Make the missing file" : `Make the ${missing.length} missing files`}
        </button>
      ) : (
        <Notice tone="info">{UPDATE_TO_MAKE_WORDS}</Notice>
      )}
      {error ? <ErrorNote message={error} /> : null}
    </div>
  );
}
