"use client";

import Image from "next/image";
import Link from "next/link";
import { Hashtags } from "@/components/run/RunOutputs";
import {
  COLUMN,
  NOTE_TONE,
  draftsNow,
  graphicDraft,
  linkNote,
  linkOf,
  subLabel,
  type CardNote,
  type DraftsNow,
  type Row,
  type RunView,
} from "@/components/run/run-screen-types";
import { Column, ErrorNote, Notice, counted } from "@/components/ui";
import { graphicOf } from "@/lib/draft-graphic";
import type { StoredGraphic } from "@/lib/geekapi/runs/outputs";
import {
  AD_PLACES,
  GRAPHIC_SIZES,
  PIECE_STATE_WORDS,
  SOCIAL_GRAPHIC_PLACES,
  placesOf,
  type LinkState,
  type Place,
} from "@/lib/run-pieces";
import { placeWords } from "@/lib/words";

export function LinkLine({ state }: { state: LinkState }) {
  if (state.kind === "link") {
    return (
      <a href={state.address} target="_blank" rel="noreferrer" className="block break-all text-sm text-brand-ocean-blue underline">
        {state.address}
      </a>
    );
  }
  if (state.kind === "fault") return <ErrorNote message={state.reason} />;
  return <p className="text-xs text-soft">{state.reason}</p>;
}

/** One piece on one place, titled "LinkedIn Page: graphic 1". */
function OutCard({ place, note, children }: { place: string; note?: CardNote; children: React.ReactNode }) {
  return (
    <article aria-label={place} className="border border-line bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-[13px]">
        <b>{place}</b>
        {note ? <span className={`text-xs font-semibold ${NOTE_TONE[note.tone]}`}>{note.words}</span> : null}
      </header>
      <div className="grid gap-2 px-3 py-2.5 text-sm">{children}</div>
    </article>
  );
}

function GraphicFile({ now, graphic, place, size, number }: { now: DraftsNow; graphic: StoredGraphic; place: Place; size: { width: number; height: number }; number: number }) {
  if (now.kind === "not_yet") return <p className="text-xs text-soft">Drawn once every piece has passed the judge, at {size.width} by {size.height}.</p>;
  if (now.kind === "never") return <p className="text-xs text-soft">Not drawn: the batch failed before its ads were drawn.</p>;
  if (now.kind === "failed") return <ErrorNote message={now.reason} />;
  const draft = graphicDraft(now.drafts, graphic, place, size);
  if (!draft.ok) return <ErrorNote message={draft.error} />;
  const address = graphicOf(draft.value);
  // What goes out shows every graphic at every size, so each is fetched only as it scrolls into view.
  return (
    <figure className="grid gap-1">
      <Image
        src={address}
        alt={`Ad ${number} for ${placeWords(place)}, ${size.width} by ${size.height}`}
        width={size.width}
        height={size.height}
        unoptimized
        loading="lazy"
        className="h-auto w-full border border-line"
      />
      <figcaption className="flex justify-between gap-2 text-xs text-soft">
        <span>
          {size.width} by {size.height}
        </span>
        <a href={address} download className="font-semibold text-brand-ocean-blue hover:underline">
          Download
        </a>
      </figcaption>
    </figure>
  );
}

/**
 * What goes out: every piece the run has written, on every place it goes, each card titled with its place and number and
 * noted with where it links. A kind not written yet says so; one that cannot be read says why. The video scripts go nowhere, so they
 * have no card: they are copied out to record.
 */
export function OutColumn({ view, rows }: { view: RunView; rows: Row[] }) {
  const { run, pieces } = view;
  const scripts = pieces.ok ? (pieces.value.counts.video_script ?? 0) : 0;
  const goesOut = rows.filter((row) => row.key !== "brief" && row.key !== "video_script");
  const anyWritten = goesOut.some((row) => row.state === "written");
  return (
    <Column title="What goes out" className={COLUMN.out}>
      {anyWritten ? null : (
        <div className="py-8 text-center">
          <h3 className="font-heading text-lg font-extrabold text-navy">Nothing written yet</h3>
          <p className="mt-2 text-sm text-soft">Each piece appears here on every place it goes, once the run has written it.</p>
        </div>
      )}
      {goesOut.map((row) => {
        if (row.state === "unreadable") return <ErrorNote key={row.key} message={`${row.name} cannot be shown: ${row.error ?? "it could not be read."}`} />;
        if (row.state !== "written") {
          return anyWritten ? (
            <p key={row.key} className="text-sm text-soft">
              {row.name}: {PIECE_STATE_WORDS[row.state].toLowerCase()}.
            </p>
          ) : null;
        }
        return <OutCards key={row.key} view={view} row={row} />;
      })}
      {scripts > 0 ? (
        <p className="text-sm text-soft">
          {scripts === 1 ? "The video script is not posted" : "The video scripts are not posted"}: copy {scripts === 1 ? "it" : "them"} from the
          planner to record.
        </p>
      ) : null}
      {run.ragPageId !== null ? <p className="text-sm text-soft">The page this run started from is its long-form piece.</p> : null}
      {run.status === "completed" ? (
        <Notice tone="good">
          The drafts are in your{" "}
          <Link href="/planner?view=list" className="font-semibold underline">
            planner
          </Link>
          , ready to schedule or copy out.
        </Notice>
      ) : null}
    </Column>
  );
}

/** Every piece of one written kind on every place it goes, piece by piece. */
function OutCards({ view, row }: { view: RunView; row: Row }) {
  const { pieces, written, article } = view;
  if (row.key === "brief") return null;
  if (row.key === "article") {
    if (!article.ok || !article.value) return null;
    return (
      <OutCard place="LinkedIn: article" note={{ words: "Copied out", tone: "soft" }}>
        <p className="font-semibold">{article.value.title}</p>
        <p className="text-xs text-soft">
          {article.value.words} words{article.value.cta ? `, closing on ${article.value.cta.label}` : ""}. Copied from the planner into
          LinkedIn: it has no API for writing an article.
        </p>
      </OutCard>
    );
  }
  if (!pieces.ok) return null;
  const kind = row.key;
  const places = placesOf(pieces.value, kind);

  if (kind === "text_post" && written.textPosts) {
    const link = linkOf(view, pieces.value);
    return (
      <>
        {written.textPosts.flatMap((post, i) =>
          places.map((place) => {
            const version = place === "linkedin" ? post.linkedin : place === "facebook" ? post.facebook : null;
            const tags = place === "linkedin" && post.linkedin ? post.linkedin.hashtags : null;
            return (
              <OutCard key={`${i}-${place}`} place={`${placeWords(place)}: text post ${i + 1}`} note={version ? linkNote(link) : undefined}>
                {version ? (
                  <>
                    <p className="whitespace-pre-wrap">{version.text}</p>
                    {tags ? <Hashtags tags={tags} /> : null}
                    <LinkLine state={link} />
                  </>
                ) : (
                  <ErrorNote message={`No ${placeWords(place)} version of this text post was written.`} />
                )}
              </OutCard>
            );
          }),
        )}
      </>
    );
  }

  if (kind === "graphic" && written.graphics) {
    const link = linkOf(view, pieces.value);
    const now = draftsNow(view);
    return (
      <>
        {written.graphics.map((graphic, i) => (
          <GraphicCards key={i} view={view} graphic={graphic} number={i + 1} places={places} link={link} now={now} />
        ))}
      </>
    );
  }

  if (kind === "carousel" && written.carousels) {
    return (
      <>
        {written.carousels.flatMap((carousel, i) =>
          places.map((place) => (
            <OutCard key={`${i}-${place}`} place={`${placeWords(place)}: carousel ${i + 1}`} note={{ words: `1 of ${carousel.slides.length}`, tone: "soft" }}>
              <div className="grid min-h-40 place-items-center bg-navy px-4 py-6 text-center text-white">
                <div>
                  <p className="font-heading text-xl font-extrabold">{carousel.title}</p>
                  <p className="mt-2 text-xs">A PDF of {counted(carousel.slides.length, "slide")}</p>
                </div>
              </div>
              <p className="text-xs text-soft">No link: a carousel goes out as its PDF.</p>
            </OutCard>
          )),
        )}
      </>
    );
  }

  if (kind === "short_video" && written.shorts) {
    return (
      <>
        {written.shorts.flatMap((short, i) =>
          places.map((place) => (
            <OutCard key={`${i}-${place}`} place={`${placeWords(place)}: Short ${i + 1}`} note={{ words: "No link", tone: "soft" }}>
              <p className="font-semibold">{short.title}</p>
              <p>{short.caption}</p>
              <p className="text-xs text-soft">No link: a Short goes out with its caption.</p>
            </OutCard>
          )),
        )}
      </>
    );
  }
  return null;
}

/**
 * One graphic on every place it goes: on each social place with its caption, its file and its link (Instagram's link is the one in the
 * bio); on each ad place as the ad, with its ad words, its files at that place's sizes and the CTA it points to.
 */
function GraphicCards({
  view,
  graphic,
  number,
  places,
  link,
  now,
}: {
  view: RunView;
  graphic: StoredGraphic;
  number: number;
  places: Place[];
  link: LinkState;
  now: DraftsNow;
}) {
  const adsCta = view.brief?.adsCta ?? null;
  return (
    <>
      {SOCIAL_GRAPHIC_PLACES.filter((place) => places.includes(place)).map((place) => {
        const caption = graphic.captions?.[place] ?? null;
        const instagram = place === "instagram";
        return (
          <OutCard
            key={place}
            place={`${placeWords(place)}: ad ${number}`}
            note={instagram ? { words: "Link in bio", tone: "soft" } : linkNote(link)}
          >
            {caption ? <p className="whitespace-pre-wrap">{caption}</p> : <ErrorNote message={`No ${placeWords(place)} caption was written.`} />}
            <GraphicFile now={now} graphic={graphic} place={place} size={GRAPHIC_SIZES[place][0]} number={number} />
            {instagram ? <p className="text-xs text-soft">Instagram links no caption: its link is the one in your bio.</p> : <LinkLine state={link} />}
          </OutCard>
        );
      })}
      {AD_PLACES.filter((place) => places.includes(place)).map((place) => (
        <OutCard
          key={place}
          place={`${placeWords(place)}: ad ${number}`}
          note={adsCta ? { words: "CTA linked", tone: "good" } : { words: "No CTA", tone: "bad" }}
        >
          <AdWords graphic={graphic} place={place} />
          <div className="grid grid-cols-2 gap-2">
            {GRAPHIC_SIZES[place].map((size) => (
              <GraphicFile key={`${size.width}x${size.height}`} now={now} graphic={graphic} place={place} size={size} number={number} />
            ))}
          </div>
          {adsCta ? (
            <p className="text-sm">
              Points to {adsCta.label}:{" "}
              <a href={adsCta.targetUrl} target="_blank" rel="noreferrer" className="break-all text-brand-ocean-blue underline">
                {adsCta.targetUrl}
              </a>
            </p>
          ) : (
            <ErrorNote message="The ads' CTA was not kept with the run's brief." />
          )}
          <p className="text-xs text-soft">
            Not posted: its words and its files are copied into {place === "meta_ads" ? "Meta Ads Manager" : "Google Ads"} from the planner.
          </p>
        </OutCard>
      ))}
    </>
  );
}

function AdWords({ graphic, place }: { graphic: StoredGraphic; place: Place }) {
  if (place === "meta_ads") {
    const meta = graphic.ads?.meta_ads ?? null;
    if (!meta) return <ErrorNote message="No words were written for the Meta ad." />;
    return (
      <dl className="grid gap-1">
        <div>
          <dt className={subLabel}>Primary text</dt>
          <dd>{meta.primaryText}</dd>
        </div>
        <div>
          <dt className={subLabel}>Headline</dt>
          <dd>{meta.headline}</dd>
        </div>
      </dl>
    );
  }
  const google = graphic.ads?.google_ads ?? null;
  if (!google) return <ErrorNote message="No words were written for the Google ad." />;
  return (
    <dl className="grid gap-1">
      <div>
        <dt className={subLabel}>Headline</dt>
        <dd>{google.headline}</dd>
      </div>
      <div>
        <dt className={subLabel}>Long headline</dt>
        <dd>{google.longHeadline}</dd>
      </div>
      <div>
        <dt className={subLabel}>Description</dt>
        <dd>{google.description}</dd>
      </div>
    </dl>
  );
}
