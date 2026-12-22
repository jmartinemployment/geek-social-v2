"use client";

import { useRouter } from "next/navigation";
import { subLabel } from "@/components/run/run-screen-types";
import { useTimeWords } from "@/components/Time";
import { ErrorNote, Notice, ReadFailed, fieldClass, labelClass } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import { earlierRunWords, type EarlierRun } from "@/lib/earlier-runs";
import type { Read, WrittenPieces } from "@/lib/geekapi/runs/outputs";
import type { AgentRun } from "@/lib/geekapi/runs/types";
import { START_WORDS, offeredKinds, type Start } from "@/lib/new-run";
import {
  AD_PLACES,
  KINDS,
  KIND_HELP,
  MIN_COUNT,
  MAX_COUNT,
  MIN_SHORTS,
  MAX_SHORTS,
  PLACES,
  isAdPlace,
  listed,
  writesArticle,
  type Kind,
  type Place,
  type RunPieces,
} from "@/lib/run-pieces";
import { kindWords, placeWords } from "@/lib/words";

/** The picker's value while no earlier post is open; an earlier post's value is its run's id. */
const NONE_OPEN = "";

/**
 * "Earlier posts", above the columns in both states: the workspace's runs newest first, each labelled by when it started, what it
 * started from, the words it was given and its state. Choosing one opens it; on an earlier post's page it is the one chosen, and Post
 * in the sidebar opens the screen ready for new pieces again. There is no "new" choice in the list. None yet is said in words, and
 * runs that could not be read are said in place, never shown as none.
 */
export function EarlierPosts({ earlier, current }: { earlier: Outcome<EarlierRun[]>; current: string | null }) {
  const router = useRouter();
  const timeWords = useTimeWords();
  const open = (id: string) => {
    if (id !== NONE_OPEN) router.push(`/post/${encodeURIComponent(id)}`);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-[22px] py-2.5 text-sm">
      {!earlier.ok ? (
        <>
          <span className="font-semibold text-navy">Earlier posts</span>
          <ReadFailed what="Your earlier posts" error={earlier.error} />
        </>
      ) : earlier.value.length === 0 ? (
        <>
          <span className="font-semibold text-navy">Earlier posts</span>
          <span className="text-soft">None yet.</span>
        </>
      ) : (
        <>
          <label htmlFor="earlier-post" className="font-semibold text-navy">
            Earlier posts
          </label>
          {/* fieldClass is full width; this one sits beside its label, as wide as its longest entry. */}
          <select id="earlier-post" value={current ?? NONE_OPEN} onChange={(event) => open(event.target.value)} className={`${fieldClass} w-auto! max-w-full`}>
            {current === null ? (
              <option value={NONE_OPEN} disabled>
                Choose one to open
              </option>
            ) : null}
            {earlier.value.map((run) => (
              <option key={run.id} value={run.id}>
                {earlierRunWords(run, timeWords(run.createdAt))}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}

export function Entry({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-navy">{label}</div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

/** Start from, as four parts of one control; read-only on a run, where the part it started from is marked. */
export function StartFrom({ starts, current, onChoose }: { starts: Start[]; current: Start | string; onChoose?: (start: Start) => void }) {
  const part = (on: boolean) => `border-l border-navy px-2 py-1.5 text-center font-semibold first:border-l-0 ${on ? "bg-navy text-white" : "bg-white text-navy"}`;
  return (
    <div>
      <div className={`${labelClass} mb-1.5`} id="start-from">
        Start from
      </div>
      <div className="grid grid-flow-col border border-navy text-sm" role="group" aria-labelledby="start-from">
        {starts.map((choice) =>
          onChoose ? (
            <button key={choice} type="button" aria-pressed={current === choice} onClick={() => onChoose(choice)} className={`${part(current === choice)} ${current === choice ? "" : "hover:bg-ground"}`}>
              {START_WORDS[choice]}
            </button>
          ) : (
            <span key={choice} aria-current={START_WORDS[choice] === current ? "true" : undefined} className={part(START_WORDS[choice] === current)}>
              {START_WORDS[choice]}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function ContentTypeFrame({ article, kinds, places, fixed }: { article: string; kinds: React.ReactNode; places: React.ReactNode; fixed?: boolean }) {
  return (
    <>
      <section aria-label="Content type" className="grid gap-3 border-t border-line pt-4">
        <h3 className="font-heading text-base font-bold text-navy">Content type</h3>
        {fixed ? (
          <Notice tone="info">This run was started before a run was asked what to make, so it made what its source fixed then.</Notice>
        ) : null}
        <div>
          <p className={subLabel}>Long form</p>
          <p className="mt-1 text-sm">{article}</p>
        </div>
        <div>
          <p className={subLabel}>Short form, made by the Short Form workflow, and how many of each</p>
          {kinds}
        </div>
        <p className="text-sm text-soft">
          An Ad is a post you don&apos;t pay for. Its picture is made by the Image Generator; there is no separate Image type.
        </p>
        <p className="text-sm text-soft">Email campaigns are coming soon.</p>
      </section>
      <section aria-label="Where it goes" className="grid gap-3 border-t border-line pt-4">
        <h3 className="font-heading text-base font-bold text-navy">Where it goes</h3>
        {places}
        <p className="text-sm text-soft">
          Each piece is fitted to every place it goes. Instagram takes Ads and Short videos only, and YouTube Short videos only. Ads (Paid)
          take Ads only: each is drawn at that system&apos;s sizes with its ad words, to copy into Meta Ads Manager or Google Ads. Nothing
          there is posted.
        </p>
      </section>
    </>
  );
}

/** One group of Where it goes' tick boxes: the places you post to, or Ads (Paid). */
function PlaceTicks({ list, places, onPlace }: { list: readonly Place[]; places: Place[]; onPlace: (place: Place, on: boolean) => void }) {
  return (
    <ul className="mt-1 grid grid-cols-2 gap-2">
      {list.map((place) => (
        <li key={place} className="flex items-center gap-2.5">
          <input
            id={`place-${place}`}
            type="checkbox"
            name="places"
            value={place}
            checked={places.includes(place)}
            onChange={(event) => onPlace(place, event.target.checked)}
            className="size-4 shrink-0 accent-orange"
          />
          <label htmlFor={`place-${place}`} className="text-sm text-navy">
            {placeWords(place)}
          </label>
        </li>
      ))}
    </ul>
  );
}

const NEW_ARTICLE =
  "The run writes one article of its own, copied out from the planner: LinkedIn has no API for writing one. Pillar, Blog and Tool page are written by their own workflow, not built yet.";
const PAGE_ARTICLE = "A run from a page writes no article: the page is its long-form piece.";

export function ChoicesForm({
  start,
  counts,
  places,
  onTick,
  onCount,
  onPlace,
}: {
  start: Start;
  counts: Partial<Record<Kind, string>>;
  places: Place[];
  onTick: (kind: Kind, on: boolean) => void;
  onCount: (kind: Kind, typed: string) => void;
  onPlace: (place: Place, on: boolean) => void;
}) {
  const offered = offeredKinds(start);
  return (
    <ContentTypeFrame
      article={start === "page" || start === "site" ? PAGE_ARTICLE : NEW_ARTICLE}
      kinds={
        <ul className="mt-2 grid gap-2.5">
          {KINDS.map((kind) => {
            if (!offered.includes(kind)) {
              return (
                <li key={kind} className="pl-[26px]">
                  <p className="text-sm font-semibold text-soft">{kindWords(kind)}</p>
                  <p className="text-xs text-soft">{KIND_HELP[kind]}</p>
                </li>
              );
            }
            const on = counts[kind] !== undefined;
            const [min, max] = kind === "short_video" ? [MIN_SHORTS, MAX_SHORTS] : [MIN_COUNT, MAX_COUNT];
            return (
              <li key={kind} className="flex items-start gap-2.5">
                <input
                  id={`kind-${kind}`}
                  type="checkbox"
                  name="kinds"
                  value={kind}
                  checked={on}
                  onChange={(event) => onTick(kind, event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-orange"
                />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`kind-${kind}`} className="text-sm font-semibold text-navy">
                    {kindWords(kind)}
                  </label>
                  <p className="text-xs text-soft">{KIND_HELP[kind]}</p>
                </div>
                {on ? (
                  <input
                    type="number"
                    name={`count-${kind}`}
                    aria-label={`How many: ${kindWords(kind)}`}
                    min={min}
                    max={max}
                    step={1}
                    inputMode="numeric"
                    value={counts[kind]}
                    onChange={(event) => onCount(kind, event.target.value)}
                    className="w-16 rounded-[3px] border border-field bg-white px-2 py-1 text-right text-sm text-navy"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      }
      places={
        <div className="grid gap-3">
          <PlaceTicks list={PLACES.filter((place) => !isAdPlace(place))} places={places} onPlace={onPlace} />
          <div>
            <p className={subLabel}>Ads (Paid)</p>
            <PlaceTicks list={AD_PLACES} places={places} onPlace={onPlace} />
          </div>
        </div>
      }
    />
  );
}

export function ChoicesRead({ run, pieces, written }: { run: AgentRun; pieces: Read<RunPieces>; written: WrittenPieces }) {
  if (!pieces.ok) {
    return (
      <section aria-label="Content type" className="grid gap-3 border-t border-line pt-4">
        <h3 className="font-heading text-base font-bold text-navy">Content type</h3>
        <ErrorNote message={pieces.error} />
      </section>
    );
  }
  const made = pieces.value;
  const ticked = PLACES.filter((place) => made.places.includes(place));
  const unticked = PLACES.filter((place) => !made.places.includes(place));
  return (
    <ContentTypeFrame
      fixed={made.fixedBySource}
      article={
        writesArticle(run)
          ? "This run writes an article of its own, copied out from the planner: LinkedIn has no API for writing one."
          : "This run writes no article: the page it started from is its long-form piece."
      }
      kinds={
        <ul className="mt-2 grid gap-2.5">
          {KINDS.map((kind) => {
            const count = made.counts[kind] ?? 0;
            return (
              <li key={kind} className="flex items-start gap-2.5">
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${count > 0 ? "text-navy" : "text-soft"}`}>{kindWords(kind)}</p>
                  <p className="text-xs text-soft">{KIND_HELP[kind]}</p>
                </div>
                {count > 0 ? (
                  <span className="rounded-[3px] border border-field bg-white px-2 py-0.5 text-sm text-navy">
                    {kind === "short_video" && made.fixedBySource
                      ? (written.shorts?.length ?? `${MIN_SHORTS} to ${MAX_SHORTS}`)
                      : count}
                  </span>
                ) : (
                  <span className="text-xs text-soft">Not made</span>
                )}
              </li>
            );
          })}
        </ul>
      }
      places={
        <div className="grid gap-1 text-sm">
          <p>
            <span className="font-semibold text-navy">Goes to: </span>
            {ticked.length > 0 ? listed(ticked.map((place) => placeWords(place))) : "no place: a video script is copied out, not posted"}
          </p>
          {unticked.length > 0 ? <p className="text-soft">Not ticked: {listed(unticked.map((place) => placeWords(place)))}</p> : null}
        </div>
      }
    />
  );
}
