"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { startRun } from "@/app/(app)/runs/new/actions";
import { BriefFields, EditBriefLink, ProjectResearch } from "@/components/run/ProjectBrief";
import {
  ArticleBody,
  CarouselBody,
  GraphicBody,
  Hashtags,
  QaBody,
  RunBriefBody,
  ScriptBody,
  ShortBody,
  TextPostBody,
  articleOf,
  readRunOutputs,
  scriptSpoken,
  spokenSeconds,
  type RunOutputs,
} from "@/components/run/RunOutputs";
import { RunLive } from "@/components/run/RunLive";
import { Timeline } from "@/components/run/Timeline";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { Badge, Column, ErrorNote, Notice, ReadFailed, Workspace, buttonClass, counted, fieldClass, labelClass, type BadgeTone } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import { bytesWords } from "@/lib/bytes";
import { briefAddress } from "@/lib/content-creator";
import { runName } from "@/lib/geekapi/runs/names";
import { writtenPieces, type Read, type StoredBrief, type StoredGraphic, type WrittenPieces } from "@/lib/geekapi/runs/outputs";
import type { AgentRun, AgentRunDraft, AgentRunStep, ArticleView, Cta, MediaView, ProjectBriefView, RagPage, RagProject } from "@/lib/geekapi/runs/types";
import { NO_LINK, START_HELP, START_WORDS, offeredKinds, readiness, wholeNumber, type PieceChoice, type Start } from "@/lib/new-run";
import {
  AD_PLACES,
  GRAPHIC_SIZES,
  KINDS,
  KIND_HELP,
  MIN_COUNT,
  MAX_COUNT,
  MIN_SHORTS,
  MAX_SHORTS,
  PIECE_STATE_WORDS,
  PLACES,
  SOCIAL_GRAPHIC_PLACES,
  countWords,
  isAdPlace,
  kindCounted,
  kindsOf,
  linkState,
  listed,
  makesAds,
  makesSentence,
  pieceState,
  placesOf,
  placesWords,
  runPiecesOf,
  startWords,
  summarySentence,
  writesArticle,
  type Kind,
  type LinkState,
  type PieceState,
  type Place,
  type RunPieces,
} from "@/lib/run-pieces";
import { kindWords, pageTypeWords, placeWords, platformWords, stepWords } from "@/lib/words";

/**
 * The one run screen (plans/screens.md, Stage 2 item 8; drawings 1-content.png and 2-new-run.png), in two states. New (`/runs/new`):
 * the Project column chooses what the run starts from, the Brief column shows the project's Content Creator brief read-only and asks
 * what to make and where it goes, and Write the pieces is offered once nothing GeekAPI would refuse is left. Run (`/runs/[id]`): the same
 * columns with the run's choices read-only, the Pieces it wrote with its log, and What goes out, the open piece on each place it goes.
 * Everything here is read from GeekAPI through the page; nothing is edited here (a piece is a draft in the planner, the brief is
 * Content Creator's).
 */

export interface NewRunScreen {
  mode: "new";
  ragAccess: boolean;
  /** Whether the workspace is the demo account's, which may start project runs but is not the RAG owner. */
  demo: boolean;
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  brief: Outcome<ProjectBriefView> | null;
  pages: Outcome<RagPage[]> | null;
  media: Outcome<MediaView>;
  ctas: Outcome<Cta[]>;
}

export interface RunStateScreen {
  mode: "run";
  run: AgentRun;
  /** The project and its brief; null for a run that did not start from a project. */
  project: Outcome<ProjectBriefView> | null;
  /** The project's published pages, for a project run: the page it starts from or links to. */
  pages: Outcome<RagPage[]> | null;
  /** The article as GeekAPI renders it; null for a run that writes none. */
  article: Outcome<ArticleView> | null;
  steps: Outcome<AgentRunStep[]>;
  /** The workspace's drafts, read once a run with graphics is complete, for the files its graphics were drawn into. */
  drafts: Outcome<AgentRunDraft[]> | null;
  /** The CTA library, read when the run names a CTA for its ads. */
  ctas: Outcome<Cta[]> | null;
  /** The row picked with ?piece=, and the piece of it with &n= (from 1). */
  piece: string | null;
  n: number | null;
}

export function RunScreen(props: NewRunScreen | RunStateScreen) {
  return props.mode === "new" ? <NewRun {...props} /> : <RunState {...props} />;
}

const COLUMN = {
  project: "lg:w-[280px] lg:shrink-0",
  brief: "lg:w-[400px] lg:shrink-0",
  pieces: "lg:min-w-0 lg:flex-1",
  out: "lg:w-[400px] lg:shrink-0",
} as const;

const subLabel = "text-xs font-semibold tracking-[.02em] text-soft";

function Entry({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-navy">{label}</div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

/** Start from, as four parts of one control; read-only on a run, where the part it started from is marked. */
function StartFrom({ starts, current, onChoose }: { starts: Start[]; current: Start | string; onChoose?: (start: Start) => void }) {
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

// ----- Content type and Where it goes, under the brief -----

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
          There is no Ad type and no Image type. An ad is a graphic sent to Meta ads or Google ads, and a graphic&apos;s picture is made by the
          Image Generator.
        </p>
        <p className="text-sm text-soft">Emails come in Stage 5, once Geek-Accounting&apos;s CRM exists.</p>
      </section>
      <section aria-label="Where it goes" className="grid gap-3 border-t border-line pt-4">
        <h3 className="font-heading text-base font-bold text-navy">Where it goes</h3>
        {places}
        <p className="text-sm text-soft">
          Each piece is fitted to every place it goes. Instagram takes graphics and Short videos only, and YouTube Short videos only. Meta
          ads and Google ads take graphics: each one sent there is the ad.
        </p>
      </section>
    </>
  );
}

const NEW_ARTICLE =
  "The run writes one article of its own, copied out from the planner: LinkedIn has no API for writing one. Pillar, Blog and Tool page are written by their own workflow, not built yet.";
const PAGE_ARTICLE = "A run from a page writes no article: the page is its long-form piece.";

function ChoicesForm({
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
      article={start === "page" ? PAGE_ARTICLE : NEW_ARTICLE}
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
        <ul className="grid grid-cols-2 gap-2">
          {PLACES.map((place) => (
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
      }
    />
  );
}

function ChoicesRead({ run, pieces, written }: { run: AgentRun; pieces: Read<RunPieces>; written: WrittenPieces }) {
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

// ----- New run -----

const START_TEXT_FROM: Record<Start, string> = {
  brief: "from the brief and the research",
  page: "from the page",
  text: "from the text you paste",
  video: "from what is said in the video",
};

function NewRun(props: NewRunScreen) {
  const router = useRouter();
  const [start, setStart] = useState<Start>(props.ragAccess ? "brief" : "text");
  const [counts, setCounts] = useState<Partial<Record<Kind, string>>>({});
  const [places, setPlaces] = useState<Place[]>([]);
  // The page the short pieces link to belongs to the project it was chosen for; choosing another project starts it again.
  const [link, setLink] = useState<{ projectId: string | null; page: string }>({ projectId: props.projectId, page: "" });
  const [ctaId, setCtaId] = useState("");
  const [result, submit, pending] = useActionState(startRun, null);

  const linkPage = link.projectId === props.projectId ? link.page : "";
  const chooseProject = (id: string) => router.replace(id ? `/runs/new?project=${encodeURIComponent(id)}` : "/runs/new", { scroll: false });
  const without = (counts: Partial<Record<Kind, string>>, kind: Kind) => {
    const kept = { ...counts };
    delete kept[kind];
    return kept;
  };
  // A Short video is cut from a video, so it is ticked only while the run starts from one.
  const chooseStart = (next: Start) => {
    setStart(next);
    if (next !== "video") setCounts((current) => without(current, "short_video"));
  };
  const tick = (kind: Kind, on: boolean) =>
    setCounts((current) => {
      if (!on) return without(current, kind);
      return { ...current, [kind]: String(kind === "short_video" ? MIN_SHORTS : MIN_COUNT) };
    });
  const place = (where: Place, on: boolean) => setPlaces((current) => (on ? PLACES.filter((p) => p === where || current.includes(p)) : current.filter((p) => p !== where)));

  const starts: Start[] = props.ragAccess ? ["brief", "page", "text", "video"] : ["text", "video"];
  const fromProject = start === "brief" || start === "page";
  // A run is started from a person's video: staging also holds images, PDFs and the Shorts cut from videos.
  const videos = props.media.ok ? props.media.value.media.filter((item) => item.kind === "source" && item.contentType.startsWith("video/")) : null;
  const choice: PieceChoice = { counts, places, linkPage, ctaId };
  const notReady = readiness(
    start,
    {
      projectId: props.projectId,
      brief: props.brief,
      pages: props.pages,
      videos: videos ? videos.length : null,
      ctas: props.ctas,
      ragOwner: props.ragAccess && !props.demo,
    },
    choice,
  );
  const ticked = KINDS.filter((kind) => counts[kind] !== undefined);
  const wantsCta = ticked.includes("graphic") && places.some(isAdPlace);
  const planned = [
    ...(start === "page" ? [] : ["an article"]),
    ...ticked.map((kind) => {
      const count = wholeNumber(counts[kind]);
      return count === null ? kindWords(kind).toLowerCase() : kindCounted(kind, count);
    }),
  ];

  return (
    <form action={submit}>
      <input type="hidden" name="start" value={start} />
      <Workspace
        footer={
          <>
            {result && !result.ok ? (
              <div className="w-full">
                <ErrorNote message={result.error} />
              </div>
            ) : null}
            {wantsCta ? <CtaChoice ctas={props.ctas} value={ctaId} onChange={setCtaId} /> : null}
            {notReady ? (
              <p className="text-soft">{notReady}</p>
            ) : (
              <span className="text-soft">The run starts as soon as you press Write the pieces.</span>
            )}
            {notReady ? null : (
              <button type="submit" disabled={pending} className={`${buttonClass.primary} ml-auto`}>
                {pending ? "Starting…" : "Write the pieces"}
              </button>
            )}
          </>
        }
      >
        <h1 className="sr-only">New run</h1>
        <div className="flex flex-col lg:flex-row">
          <Column title="Project" className={COLUMN.project}>
            {fromProject ? <ProjectChoice projects={props.projects} projectId={props.projectId} onProject={chooseProject} /> : null}
            <StartFrom starts={starts} current={start} onChoose={chooseStart} />
            <p className="-mt-1.5 text-sm text-soft">{START_HELP[start]}</p>
            {fromProject && props.projectId && props.projects?.ok ? (
              <>
                {start === "page" ? (
                  <PageChoice key={props.projectId} pages={props.pages} />
                ) : (
                  <LinkChoice pages={props.pages} value={linkPage} onChange={(page) => setLink({ projectId: props.projectId, page })} />
                )}
                <div className="space-y-1">
                  <label htmlFor="ragAngle" className={labelClass}>
                    Angle for this run <span className="font-normal text-soft">(optional)</span>
                  </label>
                  <input id="ragAngle" name="ragAngle" maxLength={500} className={fieldClass} placeholder="What the pieces should argue, and for whom" />
                  <p className="text-xs text-soft">Left empty, the run works from the brief alone.</p>
                </div>
                {props.brief?.ok ? <ProjectResearch view={props.brief.value} /> : null}
              </>
            ) : null}
            {start === "video" ? <VideoFields media={props.media} /> : null}
            {start === "text" ? <TextFields /> : null}
          </Column>

          <Column
            title="Brief"
            className={COLUMN.brief}
            actions={fromProject && props.projectId ? <EditBriefLink projectId={props.projectId} /> : undefined}
          >
            {fromProject ? (
              <BriefPane projectId={props.projectId} brief={props.brief} />
            ) : (
              <Notice tone="info">
                A run from {start === "video" ? "a video" : "text"} has no Content Creator brief. It writes its own from the{" "}
                {start === "video" ? "video" : "text"}.
              </Notice>
            )}
            <ChoicesForm
              start={start}
              counts={counts}
              places={places}
              onTick={tick}
              onCount={(kind, typed) => setCounts((current) => ({ ...current, [kind]: typed }))}
              onPlace={place}
            />
          </Column>

          <Column title="Pieces" className={COLUMN.pieces}>
            <div className="mx-auto max-w-md py-10 text-center">
              <h3 className="font-heading text-lg font-extrabold text-navy">Nothing written yet</h3>
              <p className="mt-2 text-sm text-soft">
                {ticked.length === 0
                  ? "Tick what to make under Content type, and where it goes."
                  : `Press Write the pieces. The run writes ${listed(planned)} ${START_TEXT_FROM[start]}, fits each piece to every place it goes, and checks every quote and figure before it reaches your planner.`}
              </p>
              <p className="mt-2 text-sm text-soft">Each piece appears on the run&apos;s screen as it is written.</p>
            </div>
          </Column>
        </div>
      </Workspace>
    </form>
  );
}

function BriefPane({ projectId, brief }: { projectId: string | null; brief: Outcome<ProjectBriefView> | null }) {
  if (!projectId || !brief) return <p className="text-sm text-soft">Choose a project to see its brief.</p>;
  if (!brief.ok) return <ReadFailed what="The project's brief" error={brief.error} />;
  const view = brief.value;
  return (
    <>
      {view.readable && view.refusal ? (
        <ErrorNote message={view.refusal}>
          <a href={briefAddress(view.id)} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold underline">
            Finish it in Content Creator
          </a>
        </ErrorNote>
      ) : null}
      <BriefFields view={view} />
    </>
  );
}

function ProjectChoice({ projects, projectId, onProject }: { projects: Outcome<RagProject[]> | null; projectId: string | null; onProject: (id: string) => void }) {
  if (!projects) return null;
  if (!projects.ok) return <ErrorNote message={`Your Content Creator projects could not be read: ${projects.error.message}`} />;
  if (projects.value.length === 0) {
    return <Notice tone="info">You have no Content Creator projects yet. A project&apos;s brief and research are what this run writes from.</Notice>;
  }
  return (
    <div className="space-y-1">
      <label htmlFor="ragProjectId" className={labelClass}>
        Project
      </label>
      <select id="ragProjectId" name="ragProjectId" required value={projectId ?? ""} onChange={(e) => onProject(e.target.value)} className={fieldClass}>
        <option value="">Choose a project</option>
        {projects.value.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
            {project.topic ? ` (${project.topic})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

function PageChoice({ pages }: { pages: Outcome<RagPage[]> | null }) {
  if (!pages) return null;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  if (pages.value.length === 0) return null;
  return (
    <div className="space-y-1">
      <label htmlFor="ragPageId" className={labelClass}>
        Page to start from
      </label>
      <select id="ragPageId" name="ragPageId" required defaultValue="" className={fieldClass}>
        <option value="" disabled>
          Choose a page
        </option>
        {pages.value.map((page) => (
          <option key={page.id} value={page.id}>
            {page.name} ({pageTypeWords(page.type)})
          </option>
        ))}
      </select>
      <p className="text-xs text-soft">Short pieces link to this page, at the address the crawl of your site found for it.</p>
    </div>
  );
}

/** "Short pieces link to": one of the project's published pages, or none. A project with no published page says so instead. */
function LinkChoice({ pages, value, onChange }: { pages: Outcome<RagPage[]> | null; value: string; onChange: (page: string) => void }) {
  if (!pages) return null;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  if (pages.value.length === 0) {
    return (
      <Entry label="Short pieces link to">
        No link: this project has no published page. Its text posts and graphics go out without one.
      </Entry>
    );
  }
  return (
    <div className="space-y-1">
      <label htmlFor="linkPageId" className={labelClass}>
        Short pieces link to
      </label>
      <select id="linkPageId" name="linkPageId" required value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        <option value="" disabled>
          Choose a page
        </option>
        {pages.value.map((page) => (
          <option key={page.id} value={page.id}>
            {page.name} ({pageTypeWords(page.type)})
          </option>
        ))}
        <option value={NO_LINK}>None: the short pieces carry no link</option>
      </select>
      <p className="text-xs text-soft">
        Its address is the one the crawl of your site found for it, read when the run starts. Each text post and graphic carries it; an ad
        points to its CTA.
      </p>
    </div>
  );
}

function CtaChoice({ ctas, value, onChange }: { ctas: Outcome<Cta[]>; value: string; onChange: (id: string) => void }) {
  if (!ctas.ok) return null;
  const active = ctas.value.filter((cta) => cta.isActive);
  if (active.length === 0) {
    return (
      <Link href="/ctas" className={buttonClass.secondary}>
        Add a CTA for the ads
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <label htmlFor="ctaId" className="text-soft">
        CTA for the ads
      </label>
      <select id="ctaId" name="ctaId" required value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldClass} w-auto`}>
        <option value="" disabled>
          Choose a CTA
        </option>
        {active.map((cta) => (
          <option key={cta.id} value={cta.id}>
            {cta.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TextFields() {
  return (
    <>
      <div className="space-y-1">
        <label htmlFor="sourceTitle" className={labelClass}>
          Title <span className="font-normal text-soft">(optional)</span>
        </label>
        <input id="sourceTitle" name="sourceTitle" maxLength={300} className={fieldClass} />
      </div>
      <div className="space-y-1">
        <label htmlFor="sourceText" className={labelClass}>
          Text
        </label>
        <textarea id="sourceText" name="sourceText" required rows={14} className={fieldClass} />
      </div>
    </>
  );
}

function VideoFields({ media }: { media: Outcome<MediaView> }) {
  if (!media.ok) {
    if (media.error.code === "not_configured") {
      return <Notice tone="info">The media server is not set up yet. Video runs open once it is.</Notice>;
    }
    return <ErrorNote message={`Your uploads could not be read: ${media.error.message}`} />;
  }
  const videos = media.value.media.filter((item) => item.kind === "source" && item.contentType.startsWith("video/"));
  if (videos.length === 0) {
    return (
      <Notice tone="info">
        You have no videos on the media server. Send one from your{" "}
        <Link href="/library" className="font-semibold underline">
          Media Library
        </Link>
        , then start the run from it.
      </Notice>
    );
  }

  return (
    <>
      <div className="space-y-1">
        <label htmlFor="sourceMediaId" className={labelClass}>
          Video
        </label>
        <select id="sourceMediaId" name="sourceMediaId" required defaultValue="" className={fieldClass}>
          <option value="" disabled>
            Choose a video
          </option>
          {videos.map((video) => (
            <option key={video.mediaId} value={video.mediaId}>
              {video.name} ({bytesWords(video.bytes)})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="videoTitle" className={labelClass}>
          Title <span className="font-normal text-soft">(optional; the file&apos;s name when left empty)</span>
        </label>
        <input id="videoTitle" name="videoTitle" maxLength={255} className={fieldClass} />
      </div>
    </>
  );
}

// ----- A run -----

interface RunView {
  props: RunStateScreen;
  run: AgentRun;
  outputs: RunOutputs;
  pieces: Read<RunPieces>;
  written: WrittenPieces;
  brief: StoredBrief | null;
  article: Read<ArticleView | null>;
  /** How many published pages the project has now, or null when not known. */
  projectPages: number | null;
}

function RunState(props: RunStateScreen) {
  const { run } = props;
  const outputs = readRunOutputs(run);
  const view: RunView = {
    props,
    run,
    outputs,
    pieces: runPiecesOf(run),
    written: writtenPieces(outputs.editorial.ok ? outputs.editorial.value : null, outputs.video.ok ? outputs.video.value : null),
    brief: outputs.brief.ok ? outputs.brief.value : null,
    article: articleOf(props.article),
    projectPages: props.pages?.ok ? props.pages.value.length : null,
  };
  const rows = rowsOf(view);
  const open = openRow(rows, props.piece);

  return (
    <Workspace footer={<RunFooter view={view} />}>
      <h1 className="sr-only">{runName(run)}</h1>
      <RunLive runId={run.id} status={run.status} currentStep={run.currentStep} />
      <div className="flex flex-col lg:flex-row">
        <ProjectColumn view={view} />
        <BriefColumn view={view} />
        <PiecesColumn view={view} rows={rows} open={open} />
        <OutColumn view={view} open={open} />
      </div>
    </Workspace>
  );
}

function ProjectColumn({ view }: { view: RunView }) {
  const { run, props } = view;
  const project = props.project;
  return (
    <Column title="Project" className={COLUMN.project}>
      {run.sourceType === "rag_project" ? (
        project === null ? null : project.ok ? (
          <Entry label="Project">{project.value.name}</Entry>
        ) : (
          <ReadFailed what="The project" error={project.error} />
        )
      ) : (
        <Entry label="Project">
          <span className="text-soft">None: this run writes from {run.sourceType === "video" ? "a video" : "the text pasted into it"}.</span>
        </Entry>
      )}
      <StartFrom starts={["brief", "page", "text", "video"]} current={startWords(run)} />
      {run.ragPageId !== null ? (
        <Entry label="Page to start from">
          <PageName pages={props.pages} pageId={run.ragPageId} />
        </Entry>
      ) : null}
      <LinkTo view={view} />
      {run.sourceType === "text" ? (
        <Entry label="The text">
          {run.sourceTitle ? <span className="block font-semibold">{run.sourceTitle}</span> : null}
          <span className="line-clamp-6 whitespace-pre-wrap text-soft">{run.sourceText ?? ""}</span>
        </Entry>
      ) : null}
      {run.sourceType === "video" ? <Entry label="The video">{run.sourceTitle ?? "Untitled"}</Entry> : null}
      {run.ragAngle ? <Entry label="Angle you gave this run">{run.ragAngle}</Entry> : null}
      {run.sourceType === "rag_project" && project?.ok ? <ProjectResearch view={project.value} /> : null}
      {run.sourceType === "text" ? <Entry label="Research this run quotes">The text alone: every quote and figure in the pieces comes from it.</Entry> : null}
      {run.sourceType === "video" ? (
        <Entry label="Research this run quotes">What is said in the video alone: every quote and figure comes from its transcript.</Entry>
      ) : null}
      <Entry label="Started">
        <span className="flex flex-wrap items-center gap-2">
          <Time value={run.createdAt} />
          <RunStatus status={run.status} step={run.currentStep} />
        </span>
      </Entry>
    </Column>
  );
}

/** A project's page by its id: its name and type, or why it cannot be named. */
function PageName({ pages, pageId }: { pages: Outcome<RagPage[]> | null; pageId: string }) {
  if (!pages) return <span className="text-soft">The project&apos;s pages were not read.</span>;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  const page = pages.value.find((candidate) => candidate.id === pageId);
  if (!page) return <ErrorNote message="This page is no longer one of the project's long-form pages in Content Creator." />;
  return (
    <>
      <span className="block font-semibold">{page.name}</span>
      <span className="text-soft">{pageTypeWords(page.type)}</span>
    </>
  );
}

/** "Short pieces link to" on a run: the page and its address once the run has read its brief, or why there is no link. */
function LinkTo({ view }: { view: RunView }) {
  const { run, props, pieces, brief } = view;
  if (!pieces.ok) return null;
  const pageId = pieces.value.linkPageId;
  // A project run's address is found when it reads its brief; a run from text or a video, or one made before pieces carried a link,
  // has none to find.
  const known = brief !== null || run.sourceType !== "rag_project" || pieces.value.fixedBySource;
  const state = known ? linkState(run, pieces.value, brief ? brief.link : pieces.value.fixedBySource ? undefined : null, view.projectPages) : null;
  return (
    <Entry label="Short pieces link to">
      <div className="grid gap-1 rounded-[3px] border border-line px-3 py-2">
        {run.ragPageId !== null ? <span className="font-semibold">The page this run started from</span> : null}
        {pageId !== null ? <PageName pages={props.pages} pageId={pageId} /> : null}
        {state ? <LinkLine state={state} /> : <span className="text-soft">The link is found when the run reads its brief.</span>}
      </div>
    </Entry>
  );
}

function LinkLine({ state }: { state: LinkState }) {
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

function BriefColumn({ view }: { view: RunView }) {
  const { run, props, pieces, written } = view;
  const project = props.project;
  const choices = <ChoicesRead run={run} pieces={pieces} written={written} />;
  if (run.sourceType !== "rag_project" || project === null) {
    return (
      <Column title="Brief" className={COLUMN.brief}>
        <Notice tone="info">
          A run from {run.sourceType === "video" ? "a video" : "text"} has no Content Creator brief. It writes its own from the{" "}
          {run.sourceType === "video" ? "video" : "text"}, shown under Pieces as the run&apos;s brief.
        </Notice>
        {choices}
      </Column>
    );
  }
  if (!project.ok) {
    return (
      <Column title="Brief" className={COLUMN.brief}>
        <ReadFailed what="The project's brief" error={project.error} />
        {choices}
      </Column>
    );
  }
  const brief = project.value;
  return (
    <Column title="Brief" className={COLUMN.brief} actions={<EditBriefLink projectId={brief.id} />}>
      {brief.readable && brief.refusal ? <Notice tone="warn">{brief.refusal} A new run from this project is refused until it is.</Notice> : null}
      <BriefFields view={brief} />
      {choices}
    </Column>
  );
}

// ----- Pieces -----

type RowKey = "brief" | "article" | Kind;
type RowState = PieceState | "unreadable";

interface Row {
  key: RowKey;
  name: string;
  places: string | null;
  state: RowState;
  /** Why it could not be read, when it could not. */
  error: string | null;
}

const STATE_TONE: Record<RowState, BadgeTone> = {
  waiting: "neutral",
  writing: "busy",
  written: "good",
  not_written: "bad",
  unknown: "warn",
  unreadable: "bad",
};

/** The pieces of one kind the run has written, or null while it has none. */
function listOf(written: WrittenPieces, kind: Kind): readonly unknown[] | null {
  switch (kind) {
    case "text_post":
      return written.textPosts;
    case "graphic":
      return written.graphics;
    case "carousel":
      return written.carousels;
    case "video_script":
      return written.scripts;
    case "short_video":
      return written.shorts;
  }
}

/** Each row of the Pieces column: the run's own brief, its article when it writes one, then each kind with its count and places. */
function rowsOf(view: RunView): Row[] {
  const { run, outputs, pieces, written, article } = view;
  const row = (key: RowKey, name: string, places: string | null, read: Read<unknown>, done: boolean): Row =>
    read.ok ? { key, name, places, state: pieceState(run.status, done), error: null } : { key, name, places, state: "unreadable", error: read.error };

  const rows: Row[] = [row("brief", "The run's brief", null, outputs.brief, outputs.brief.ok && outputs.brief.value !== null)];
  if (writesArticle(run)) rows.push(row("article", "Article", "LinkedIn, copied out", article, article.ok && article.value !== null));
  if (!pieces.ok) return rows;
  for (const kind of kindsOf(pieces.value)) {
    const list = listOf(written, kind);
    const read = kind === "video_script" || kind === "short_video" ? outputs.video : outputs.editorial;
    const places = kind === "video_script" ? "Copied out to record" : placesWords(placesOf(pieces.value, kind));
    rows.push(row(kind, countWords(pieces.value, kind, list ? list.length : null), places, read, (list?.length ?? 0) > 0));
  }
  return rows;
}

/** The row shown open: the one picked, or else the first piece written, or else the run's brief once written. */
function openRow(rows: Row[], picked: string | null): Row | null {
  const chosen = rows.find((row) => row.key === picked);
  if (chosen) return chosen;
  return rows.find((row) => row.key !== "brief" && row.state === "written") ?? rows.find((row) => row.state === "written") ?? null;
}

const pieceHref = (runId: string, key: string, n?: number) =>
  `/runs/${encodeURIComponent(runId)}?piece=${key}${n === undefined ? "" : `&n=${n}`}`;

/** Which of a kind's written pieces is open (from 1), or why the one asked for is not there. */
function pieceNumber(view: RunView, kind: Kind): { n: number; total: number; missing: string | null } {
  const total = listOf(view.written, kind)?.length ?? 0;
  const asked = view.props.piece === kind ? view.props.n : null;
  if (asked === null) return { n: 1, total, missing: null };
  if (asked >= 1 && asked <= total) return { n: asked, total, missing: null };
  return { n: 1, total, missing: `This run has no ${kindWords(kind).toLowerCase()} ${asked}: it has written ${total}.` };
}

function PiecesColumn({ view, rows, open }: { view: RunView; rows: Row[]; open: Row | null }) {
  const { run, outputs, props, pieces } = view;
  return (
    <Column title="Pieces" className={COLUMN.pieces}>
      <p className="text-sm text-soft">{pieces.ok ? makesSentence(run, pieces.value) : pieces.error}</p>
      {run.status === "failed" ? (
        <ErrorNote
          message={`The run failed${run.failureStep ? ` at "${stepWords(run.failureStep)}"` : ""}: ${run.errorMessage ?? "GeekAPI recorded no reason."}`}
        />
      ) : null}
      <ul className="border-b border-line pb-3">
        {rows.map((row) => {
          const on = open?.key === row.key;
          return (
            <li key={row.key}>
              <Link
                href={pieceHref(run.id, row.key)}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={`flex items-center justify-between gap-3 border-l-[3px] px-3 py-2.5 text-sm ${on ? "border-orange bg-ground" : "border-transparent hover:bg-ground"}`}
              >
                <span>
                  <b className={on ? "text-orange" : "text-navy"}>{row.name}</b>
                  {row.places ? <span className="ml-1.5 text-xs text-soft">{row.places}</span> : null}
                </span>
                <Badge tone={STATE_TONE[row.state]}>{row.state === "unreadable" ? "Cannot be read" : PIECE_STATE_WORDS[row.state]}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>
      {open ? <OpenPiece view={view} row={open} /> : null}
      {outputs.qa.ok ? (
        outputs.qa.value ? (
          <section>
            <h3 className="mb-2 font-heading text-base font-bold text-navy">Checked by the judge</h3>
            <QaBody report={outputs.qa.value} />
          </section>
        ) : null
      ) : (
        <ErrorNote message={outputs.qa.error} />
      )}
      <section>
        <h3 className="mb-2 font-heading text-base font-bold text-navy">Run log</h3>
        {props.steps.ok ? <Timeline runId={run.id} initial={props.steps.value} /> : <ReadFailed what="The run's log" error={props.steps.error} />}
      </section>
    </Column>
  );
}

function OpenPiece({ view, row }: { view: RunView; row: Row }) {
  const { run, outputs, article, written, pieces } = view;
  if (row.state === "unreadable") return <ErrorNote message={row.error ?? `${row.name} could not be read.`} />;
  if (row.state !== "written") {
    return (
      <section aria-label={row.name}>
        <h3 className="mb-2 font-heading text-base font-bold text-navy">{row.name}</h3>
        <p className="text-sm text-soft">{PIECE_STATE_WORDS[row.state]}. It shows here once the run has written it.</p>
      </section>
    );
  }
  if (row.key === "brief") {
    return outputs.brief.ok && outputs.brief.value ? (
      <section aria-label={row.name}>
        <h3 className="mb-2 font-heading text-base font-bold text-navy">{row.name}</h3>
        <RunBriefBody brief={outputs.brief.value} />
      </section>
    ) : null;
  }
  if (row.key === "article") {
    return article.ok && article.value ? (
      <section aria-label={row.name}>
        <h3 className="mb-2 font-heading text-base font-bold text-navy">{row.name}</h3>
        <ArticleBody view={article.value} />
      </section>
    ) : null;
  }

  const kind = row.key;
  const { n, total, missing } = pieceNumber(view, kind);
  const title = `${kindWords(kind)} ${n} of ${total}`;
  const i = n - 1;
  let body: React.ReactNode = null;
  if (kind === "text_post" && written.textPosts) body = <TextPostBody post={written.textPosts[i]} />;
  if (kind === "graphic" && written.graphics && pieces.ok) body = <GraphicBody graphic={written.graphics[i]} places={placesOf(pieces.value, "graphic")} />;
  if (kind === "carousel" && written.carousels) body = <CarouselBody carousel={written.carousels[i]} />;
  if (kind === "video_script" && written.scripts) body = <ScriptBody script={written.scripts[i]} />;
  if (kind === "short_video" && written.shorts) {
    const segments = view.brief?.transcript?.segments ?? null;
    body = <ShortBody short={written.shorts[i]} segments={segments} cut={run.derivedMediaIds.length === written.shorts.length} />;
  }
  return (
    <section aria-label={title}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-base font-bold text-navy">{title}</h3>
        <nav aria-label={`${kindWords(kind)} pages`} className="text-sm">
          {n > 1 ? (
            <Link href={pieceHref(run.id, kind, n - 1)} scroll={false} className="text-brand-ocean-blue hover:underline">
              ‹ Previous
            </Link>
          ) : (
            <span className="text-soft">‹ Previous</span>
          )}
          <span className="text-soft"> · </span>
          {n < total ? (
            <Link href={pieceHref(run.id, kind, n + 1)} scroll={false} className="text-brand-ocean-blue hover:underline">
              Next ›
            </Link>
          ) : (
            <span className="text-soft">Next ›</span>
          )}
        </nav>
      </div>
      {missing ? <ErrorNote message={missing} /> : null}
      {body}
    </section>
  );
}

// ----- What goes out -----

function OutCard({ place, note, children }: { place: string; note?: string; children: React.ReactNode }) {
  return (
    <article aria-label={place} className="border border-line bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-[13px]">
        <b>{place}</b>
        {note ? <span className="text-xs font-semibold text-status-good">{note}</span> : null}
      </header>
      <div className="grid gap-2 px-3 py-2.5 text-sm">{children}</div>
    </article>
  );
}

/** Where the drafts the run left in the planner stand, for finding the file a graphic was drawn into. */
type DraftsNow = { kind: "not_yet" } | { kind: "never" } | { kind: "failed"; reason: string } | { kind: "read"; drafts: AgentRunDraft[] };

function draftsNow(view: RunView): DraftsNow {
  if (view.run.status === "failed") return { kind: "never" };
  if (view.run.status !== "completed" || view.props.drafts === null) return { kind: "not_yet" };
  if (!view.props.drafts.ok) return { kind: "failed", reason: `Your drafts could not be read, so its file is not shown: ${view.props.drafts.error.message}` };
  return { kind: "read", drafts: view.props.drafts.value.filter((draft) => draft.runId === view.run.id && draft.postType === "graphic") };
}

/**
 * The draft a graphic was drawn into for one place and size. A social graphic's draft holds its caption on that place; an ad's draft is
 * laid out by GeekAPI under the place and size it is for ("Meta ads, 1080 by 1080") and titled with the ad's headline.
 */
function graphicDraft(drafts: AgentRunDraft[], graphic: StoredGraphic, place: Place, size: { width: number; height: number }): Read<AgentRunDraft> {
  const heading = `${platformWords(place)}, ${size.width} by ${size.height}`;
  const adHeadline = place === "meta_ads" ? graphic.ads?.meta_ads?.headline : place === "google_ads" ? graphic.ads?.google_ads?.headline : undefined;
  const caption = place === "linkedin" || place === "facebook" || place === "instagram" ? graphic.captions?.[place] : undefined;
  const found = drafts.filter((draft) => {
    if (draft.platform !== place) return false;
    if (isAdPlace(place)) return draft.bodyText.split("\n", 1)[0] === heading && draft.title === adHeadline?.trim();
    return draft.bodyText === caption;
  });
  if (found.length === 1) return { ok: true, value: found[0] };
  if (found.length === 0) {
    return { ok: false, error: "Its draft is not among your newest drafts in the planner (deleted, or older), so its file is not shown." };
  }
  return { ok: false, error: "More than one draft holds these same words, so which file is this graphic's cannot be told." };
}

function GraphicFile({ now, graphic, place, size, number }: { now: DraftsNow; graphic: StoredGraphic; place: Place; size: { width: number; height: number }; number: number }) {
  if (now.kind === "not_yet") return <p className="text-xs text-soft">Drawn once every piece has passed the judge, at {size.width} by {size.height}.</p>;
  if (now.kind === "never") return <p className="text-xs text-soft">Not drawn: the run failed before its graphics were drawn.</p>;
  if (now.kind === "failed") return <ErrorNote message={now.reason} />;
  const draft = graphicDraft(now.drafts, graphic, place, size);
  if (!draft.ok) return <ErrorNote message={draft.error} />;
  const address = `/api/drafts/${encodeURIComponent(draft.value.id)}/graphic.jpg`;
  return (
    <figure className="grid gap-1">
      <Image
        src={address}
        alt={`Graphic ${number} for ${placeWords(place)}, ${size.width} by ${size.height}`}
        width={size.width}
        height={size.height}
        unoptimized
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

function OutColumn({ view, open }: { view: RunView; open: Row | null }) {
  const { run, pieces } = view;
  const scripts = pieces.ok ? (pieces.value.counts.video_script ?? 0) : 0;
  return (
    <Column title="What goes out" className={COLUMN.out}>
      {open === null ? (
        <div className="py-8 text-center">
          <h3 className="font-heading text-lg font-extrabold text-navy">Nothing written yet</h3>
          <p className="mt-2 text-sm text-soft">Each piece appears here on every place it goes, once the run has written it.</p>
        </div>
      ) : (
        <OutCards view={view} row={open} />
      )}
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

function OutCards({ view, row }: { view: RunView; row: Row }) {
  const { run, pieces, written, article, brief } = view;
  if (row.state !== "written") return <p className="text-sm text-soft">{row.name} shows here on every place it goes once the run has written it.</p>;
  if (row.key === "brief") return <p className="text-sm text-soft">The run&apos;s brief is what its pieces are written from; it does not go out. Pick a piece to see it here.</p>;
  if (row.key === "article") {
    if (!article.ok || !article.value) return null;
    return (
      <OutCard place="LinkedIn: article" note="Copied out">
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
  const { n } = pieceNumber(view, kind);
  const i = n - 1;
  const link = brief ? linkState(run, pieces.value, brief.link, view.projectPages) : null;
  const linkLine = link ? <LinkLine state={link} /> : null;
  const places = placesOf(pieces.value, kind);

  if (kind === "text_post" && written.textPosts) {
    const post = written.textPosts[i];
    return (
      <>
        {places.map((place) => {
          const version = place === "linkedin" ? post.linkedin : place === "facebook" ? post.facebook : null;
          const tags = place === "linkedin" && post.linkedin ? post.linkedin.hashtags : null;
          return (
            <OutCard key={place} place={`${placeWords(place)}: text post ${n}`}>
              {version ? (
                <>
                  <p className="whitespace-pre-wrap">{version.text}</p>
                  {tags ? <Hashtags tags={tags} /> : null}
                  {linkLine}
                </>
              ) : (
                <ErrorNote message={`No ${placeWords(place)} version of this text post was written.`} />
              )}
            </OutCard>
          );
        })}
      </>
    );
  }

  if (kind === "graphic" && written.graphics) {
    const graphic = written.graphics[i];
    const now = draftsNow(view);
    const adsCta = brief?.adsCta ?? null;
    return (
      <>
        {SOCIAL_GRAPHIC_PLACES.filter((place) => places.includes(place)).map((place) => {
          const caption = graphic.captions?.[place] ?? null;
          return (
            <OutCard key={place} place={`${placeWords(place)}: graphic ${n}`}>
              {caption ? <p className="whitespace-pre-wrap">{caption}</p> : <ErrorNote message={`No ${placeWords(place)} caption was written.`} />}
              <GraphicFile now={now} graphic={graphic} place={place} size={GRAPHIC_SIZES[place][0]} number={n} />
              {place === "instagram" ? <p className="text-xs text-soft">Instagram links no caption: its link is the one in your bio.</p> : linkLine}
            </OutCard>
          );
        })}
        {AD_PLACES.filter((place) => places.includes(place)).map((place) => (
          <OutCard key={place} place={`${placeWords(place)}: graphic ${n}`} note="The ad">
            <AdWords graphic={graphic} place={place} />
            <div className="grid grid-cols-2 gap-2">
              {GRAPHIC_SIZES[place].map((size) => (
                <GraphicFile key={`${size.width}x${size.height}`} now={now} graphic={graphic} place={place} size={size} number={n} />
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

  if (kind === "carousel" && written.carousels) {
    const carousel = written.carousels[i];
    return (
      <OutCard place={`${placeWords("linkedin")}: carousel ${n}`} note={`1 of ${carousel.slides.length}`}>
        <div className="grid min-h-40 place-items-center bg-navy px-4 py-6 text-center text-white">
          <div>
            <p className="font-heading text-xl font-extrabold">{carousel.title}</p>
            <p className="mt-2 text-xs">A PDF of {counted(carousel.slides.length, "slide")}</p>
          </div>
        </div>
        <p className="text-xs text-soft">No link: a carousel goes out as its PDF.</p>
      </OutCard>
    );
  }

  if (kind === "video_script" && written.scripts) {
    const script = written.scripts[i];
    return (
      <OutCard place={`Video script ${n}`} note="Copied out">
        <p className="font-semibold">{script.hook}</p>
        <p className="text-xs text-soft">About {spokenSeconds(scriptSpoken(script))} s spoken. The video script is not posted: it is copied from the planner to record.</p>
      </OutCard>
    );
  }

  if (kind === "short_video" && written.shorts) {
    const short = written.shorts[i];
    return (
      <>
        {places.map((place) => (
          <OutCard key={place} place={`${placeWords(place)}: Short ${n}`}>
            <p className="font-semibold">{short.title}</p>
            <p>{short.caption}</p>
            <p className="text-xs text-soft">No link: a Short goes out with its caption.</p>
          </OutCard>
        ))}
      </>
    );
  }
  return null;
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

// ----- The footer -----

/** What the run copies out rather than posts: its article, its ads and its scripts, as "Copy …" names them. */
function copyOutWords(view: RunView): string | null {
  if (!view.pieces.ok) return null;
  const pieces = view.pieces.value;
  const scripts = pieces.counts.video_script ?? 0;
  const parts = [
    ...(writesArticle(view.run) ? ["the article"] : []),
    ...(makesAds(pieces) ? ["the ads"] : []),
    ...(scripts > 0 ? [scripts === 1 ? "the script" : "the scripts"] : []),
  ];
  return parts.length > 0 ? `Copy ${listed(parts)}` : null;
}

/** The CTA the run's ads point to: as its brief froze it, or as the library names it until then. */
function AdsCta({ view }: { view: RunView }) {
  const { pieces, brief, props } = view;
  if (!pieces.ok || !makesAds(pieces.value)) return null;
  if (brief?.adsCta) {
    return (
      <span>
        <span className="text-soft">CTA for the ads: </span>
        <a href={brief.adsCta.targetUrl} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">
          {brief.adsCta.label}
        </a>
      </span>
    );
  }
  const ctaId = pieces.value.ctaId;
  if (ctaId === null) return <ErrorNote message="This run sends graphics to an ad place but names no CTA for the ads." />;
  if (!props.ctas) return null;
  if (!props.ctas.ok) return <ErrorNote message={`The CTA for the ads could not be read: ${props.ctas.error.message}`} />;
  const cta = props.ctas.value.find((candidate) => candidate.id === ctaId);
  return cta ? (
    <span>
      <span className="text-soft">CTA for the ads: </span>
      <span className="font-semibold text-navy">{cta.label}</span>
    </span>
  ) : (
    <ErrorNote message="The CTA chosen for the ads is no longer in your CTA library." />
  );
}

function RunFooter({ view }: { view: RunView }) {
  const copy = copyOutWords(view);
  return (
    <>
      <p className="text-soft">{view.pieces.ok ? summarySentence(view.pieces.value) : view.pieces.error}</p>
      <AdsCta view={view} />
      {view.run.status === "completed" && copy ? (
        <Link href={`/planner?view=list&copy=${encodeURIComponent(view.run.id)}`} className={`${buttonClass.secondary} ml-auto`}>
          {copy}
        </Link>
      ) : null}
    </>
  );
}
