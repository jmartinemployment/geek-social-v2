"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { startRun } from "@/app/(app)/post/actions";
import { BriefFields, ProjectResearch } from "@/components/run/ProjectBrief";
import { ChoicesForm, ChoicesRead, EarlierPosts, Entry, StartFrom } from "@/components/run/RunChoices";
import { LinkLine, OutColumn } from "@/components/run/RunOutColumn";
import {
  ArticleBody,
  CarouselBody,
  GraphicBody,
  QaBody,
  RunBriefBody,
  ScriptBody,
  ShortBody,
  TextPostBody,
  articleOf,
  readRunOutputs,
} from "@/components/run/RunOutputs";
import { RunLive } from "@/components/run/RunLive";
import { Timeline } from "@/components/run/Timeline";
import {
  COLUMN,
  STATE_TONE,
  copyOutWords,
  openRow,
  pieceHref,
  pieceNumber,
  rowsOf,
  type NewRunScreen,
  type Row,
  type RunStateScreen,
  type RunView,
} from "@/components/run/run-screen-types";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { Badge, Column, ErrorNote, Notice, ReadFailed, Workspace, buttonClass, fieldClass, labelClass } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import { bytesWords } from "@/lib/bytes";
import { runName } from "@/lib/geekapi/runs/names";
import { writtenPieces } from "@/lib/geekapi/runs/outputs";
import type { Cta, MediaView, ProjectBriefView, RagPage, RagProject, SitePageList } from "@/lib/geekapi/runs/types";
import { NO_LINK, START_HELP, hasAddress, readiness, wholeNumber, type PieceChoice, type Start } from "@/lib/new-run";
import {
  KINDS,
  MIN_COUNT,
  MIN_SHORTS,
  PIECE_STATE_WORDS,
  PLACES,
  isAdPlace,
  kindCounted,
  linkState,
  listed,
  makesAds,
  makesSentence,
  placesOf,
  runPiecesOf,
  startWords,
  summarySentence,
  type Kind,
  type Place,
} from "@/lib/run-pieces";
import { kindWords, pageTypeWords, stepWords } from "@/lib/words";

export type { NewRunScreen, RunStateScreen };

/**
 * The Post screen, in two states. New (`/post`): the Project column chooses what the run starts from,
 * the Brief column shows the project's Content Creator brief read-only and asks what to make and where
 * it goes, and Write the pieces is offered once nothing GeekAPI would refuse is left. Earlier (`/post/[id]`):
 * the same columns with the run's choices read-only, the Pieces it wrote with its log, and What goes out,
 * every piece on every place it goes.
 */
export function RunScreen(props: NewRunScreen | RunStateScreen) {
  return props.mode === "new" ? <NewRun {...props} /> : <RunState {...props} />;
}

// ----- New run -----

const START_TEXT_FROM: Record<Start, string> = {
  brief: "from the brief and the research",
  page: "from the page",
  site: "from the page of your site",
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
  const chooseProject = (id: string) => router.replace(id ? `/post?project=${encodeURIComponent(id)}` : "/post", { scroll: false });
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

  const starts: Start[] = props.ragAccess ? ["brief", "page", "site", "text", "video"] : ["text", "video"];
  const fromProject = start === "brief" || start === "page" || start === "site";
  // A run is started from a person's video: staging also holds images, PDFs and the Shorts cut from videos.
  const videos = props.media.ok ? props.media.value.media.filter((item) => item.kind === "source" && item.contentType.startsWith("video/")) : null;
  const choice: PieceChoice = { counts, places, linkPage, ctaId };
  const notReady = readiness(
    start,
    {
      projectId: props.projectId,
      brief: props.brief,
      pages: props.pages,
      sitePages: props.sitePages ?? null,
      videos: videos ? videos.length : null,
      ctas: props.ctas,
    },
    choice,
  );
  const ticked = KINDS.filter((kind) => counts[kind] !== undefined);
  const wantsCta = ticked.includes("graphic") && places.some(isAdPlace);
  const planned = [
    ...(start === "page" || start === "site" ? [] : ["an article"]),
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
        <h1 className="sr-only">Post</h1>
        <EarlierPosts earlier={props.earlier} current={null} />
        <div className="flex flex-col lg:flex-row">
          <Column title="Project" className={COLUMN.project}>
            {fromProject ? <ProjectChoice projects={props.projects} projectId={props.projectId} onProject={chooseProject} /> : null}
            <StartFrom starts={starts} current={start} onChoose={chooseStart} />
            <p className="-mt-1.5 text-sm text-soft">{START_HELP[start]}</p>
            {fromProject && props.projectId && props.projects?.ok ? (
              <>
                {start === "site" ? (
                  <SitePageChoice key={props.projectId} sitePages={props.sitePages ?? null} />
                ) : start === "page" ? (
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

          <Column title="Brief" className={COLUMN.brief}>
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
      {view.readable && view.refusal ? <ErrorNote message={view.refusal} /> : null}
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

/** A page as the page selects offer it: its name and type, and, when the crawl holds no address for it, that it has none. */
function PageOption({ page }: { page: RagPage }) {
  return (
    <option value={page.id} disabled={!hasAddress(page)}>
      {page.name} ({pageTypeWords(page.type)}){hasAddress(page) ? "" : ": no address"}
    </option>
  );
}

function PageAddress({ page }: { page: RagPage }) {
  return <p className="break-all text-xs text-soft">{page.address}</p>;
}

function NoAddresses({ pages }: { pages: RagPage[] }) {
  const missing = pages.flatMap((page) => (page.noAddress === null ? [] : [{ id: page.id, why: page.noAddress }]));
  if (missing.length === 0) return null;
  return (
    <Notice tone="warn">
      <ul className="grid gap-1 text-xs">
        {missing.map((page) => (
          <li key={page.id}>{page.why}</li>
        ))}
      </ul>
    </Notice>
  );
}

function CrawlNote({ pages }: { pages: RagPage[] }) {
  const crawledAt = pages.find((page) => page.crawledAt)?.crawledAt;
  if (!crawledAt) return null;
  return (
    <p className="text-xs text-soft">
      Addresses from the crawl of your site made <Time value={crawledAt} />.
    </p>
  );
}

function SitePageChoice({ sitePages }: { sitePages: Outcome<SitePageList> | null }) {
  const [value, setValue] = useState("");
  if (!sitePages) return null;
  if (!sitePages.ok) return <ErrorNote message={`Your site's pages could not be read: ${sitePages.error.message}`} />;
  const { runId, crawledAt, pages } = sitePages.value;
  if (pages.length === 0) return <p className="text-sm text-soft">The newest crawl of your site holds no page to start from.</p>;
  const sections = [...new Set(pages.map((page) => page.section))];
  const chosen = pages.find((page) => page.pageId === value) ?? null;
  return (
    <div className="space-y-1">
      <label htmlFor="sitePageId" className={labelClass}>
        Page of your site
      </label>
      <select id="sitePageId" name="sitePageId" required value={value} onChange={(e) => setValue(e.target.value)} className={fieldClass}>
        <option value="" disabled>
          Choose a page
        </option>
        {sections.map((section) => (
          <optgroup key={section} label={section}>
            {pages
              .filter((page) => page.section === section)
              .map((page) => (
                <option key={page.pageId} value={page.pageId}>
                  {page.title}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <input type="hidden" name="siteRunId" value={runId} />
      {chosen ? <p className="break-all text-xs text-soft">{chosen.url}</p> : null}
      <p className="text-xs text-soft">
        {pages.length} pages from the crawl of your site{crawledAt ? (
          <>
            {" "}
            made <Time value={crawledAt} />
          </>
        ) : null}
        .
      </p>
    </div>
  );
}

function PageChoice({ pages }: { pages: Outcome<RagPage[]> | null }) {
  const [value, setValue] = useState("");
  if (!pages) return null;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  if (pages.value.length === 0) return null;
  const chosen = pages.value.find((page) => page.id === value && hasAddress(page)) ?? null;
  return (
    <div className="space-y-1">
      <label htmlFor="ragPageId" className={labelClass}>
        Page to start from
      </label>
      <select id="ragPageId" name="ragPageId" required value={value} onChange={(e) => setValue(e.target.value)} className={fieldClass}>
        <option value="" disabled>
          Choose a page
        </option>
        {pages.value.map((page) => (
          <PageOption key={page.id} page={page} />
        ))}
      </select>
      {chosen ? (
        <PageAddress page={chosen} />
      ) : (
        <p className="text-xs text-soft">Short pieces link to this page, at the address the crawl of your site holds for it.</p>
      )}
      <CrawlNote pages={pages.value} />
      <NoAddresses pages={pages.value} />
    </div>
  );
}

function LinkChoice({ pages, value, onChange }: { pages: Outcome<RagPage[]> | null; value: string; onChange: (page: string) => void }) {
  if (!pages) return null;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  if (pages.value.length === 0) {
    return (
      <Entry label="Short pieces link to">
        No link: this project has no published page. Its text posts and ads go out without one.
      </Entry>
    );
  }
  const chosen = pages.value.find((page) => page.id === value && hasAddress(page)) ?? null;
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
          <PageOption key={page.id} page={page} />
        ))}
        <option value={NO_LINK}>None: the short pieces carry no link</option>
      </select>
      {chosen ? (
        <PageAddress page={chosen} />
      ) : (
        <p className="text-xs text-soft">Each text post and ad carries the chosen page&apos;s address; a paid ad points to its CTA.</p>
      )}
      <CrawlNote pages={pages.value} />
      <NoAddresses pages={pages.value} />
    </div>
  );
}

function CtaChoice({ ctas, value, onChange }: { ctas: Outcome<Cta[]>; value: string; onChange: (id: string) => void }) {
  if (!ctas.ok) return null;
  const active = ctas.value.filter((cta) => cta.isActive);
  if (active.length === 0) {
    return (
      <Link href="/ctas" className={buttonClass.secondary}>
        Add a CTA for Ads (Paid)
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <label htmlFor="ctaId" className="text-soft">
        CTA for Ads (Paid)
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
      <EarlierPosts earlier={props.earlier} current={run.id} />
      <div className="flex flex-col lg:flex-row">
        <ProjectColumn view={view} />
        <BriefColumn view={view} />
        <PiecesColumn view={view} rows={rows} open={open} />
        <OutColumn view={view} rows={rows} />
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
      <StartFrom starts={["brief", "page", "site", "text", "video"]} current={startWords(run)} />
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

function LinkTo({ view }: { view: RunView }) {
  const { run, props, pieces, brief } = view;
  if (!pieces.ok) return null;
  const pageId = pieces.value.linkPageId;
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
    <Column title="Brief" className={COLUMN.brief}>
      {brief.readable && brief.refusal ? <Notice tone="warn">{brief.refusal} A new run from this project is refused until it is.</Notice> : null}
      <BriefFields view={brief} />
      {choices}
    </Column>
  );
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

// ----- The footer -----

function AdsCta({ view }: { view: RunView }) {
  const { pieces, brief, props } = view;
  if (!pieces.ok || !makesAds(pieces.value)) return null;
  if (brief?.adsCta) {
    return (
      <span>
        <span className="text-soft">CTA for Ads (Paid): </span>
        <a href={brief.adsCta.targetUrl} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">
          {brief.adsCta.label}
        </a>
      </span>
    );
  }
  const ctaId = pieces.value.ctaId;
  if (ctaId === null) return <ErrorNote message="This batch makes Ads (Paid) but names no CTA for them." />;
  if (!props.ctas) return null;
  if (!props.ctas.ok) return <ErrorNote message={`The CTA for Ads (Paid) could not be read: ${props.ctas.error.message}`} />;
  const cta = props.ctas.value.find((candidate) => candidate.id === ctaId);
  return cta ? (
    <span>
      <span className="text-soft">CTA for Ads (Paid): </span>
      <span className="font-semibold text-navy">{cta.label}</span>
    </span>
  ) : (
    <ErrorNote message="The CTA chosen for Ads (Paid) is no longer in your CTA library." />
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
