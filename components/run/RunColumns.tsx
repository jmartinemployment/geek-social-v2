import Link from "next/link";
import { BriefFields, EditBriefLink, ProjectResearch } from "@/components/run/ProjectBrief";
import {
  ArticleBody,
  CarouselBody,
  Hashtags,
  PostBody,
  QaBody,
  RunBriefBody,
  ScriptBody,
  ShortsBody,
  spokenSeconds,
  scriptSpoken,
  type RunOutputs,
} from "@/components/run/RunOutputs";
import { Timeline } from "@/components/run/Timeline";
import { RunStatus } from "@/components/run-status";
import { Time } from "@/components/Time";
import { Badge, Column, ErrorNote, Notice, ReadFailed, counted, type BadgeTone } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import type { Read } from "@/lib/geekapi/runs/outputs";
import type { AgentRun, AgentRunStep, ArticleView, ProjectBriefView, RagPage } from "@/lib/geekapi/runs/types";
import { PIECE_STATE_WORDS, makesSentence, pieceState, piecesFor, type PieceKey, type PieceState } from "@/lib/run-pieces";
import { pageTypeWords, sourceTypeWords, stepWords } from "@/lib/words";

/**
 * A run's screen, in four columns (drawing 1-content.png): the Project it started from, the Brief it read, the Pieces it wrote with
 * its log, and What goes out, each piece as it will look where it goes. Everything here is read from GeekAPI; nothing is edited here
 * (a piece is edited as a draft in the planner, the brief in Content Creator).
 */

export interface RunScreen {
  run: AgentRun;
  /** The project and its brief; null for a run that did not start from a project. */
  project: Outcome<ProjectBriefView> | null;
  /** The page a page run started from; null when the run did not start from one. */
  startPage: Read<RagPage> | null;
  outputs: RunOutputs;
  article: Read<ArticleView | null>;
  steps: Outcome<AgentRunStep[]>;
  /** The piece picked with ?piece=, or null for the first one written. */
  picked: string | null;
}

const startsFromPage = (run: AgentRun) => run.ragPageId !== null;

/** How the run started, in the words New run offers. */
export function startWords(run: AgentRun): string {
  if (run.sourceType === "rag_project") return startsFromPage(run) ? "A page" : "The brief";
  if (run.sourceType === "text") return "Text";
  if (run.sourceType === "video") return "A video";
  return sourceTypeWords(run.sourceType);
}

function Entry({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-navy">{label}</div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

export function ProjectColumn({ screen }: { screen: RunScreen }) {
  const { run, project, startPage } = screen;
  return (
    <Column title="Project" className="lg:w-[300px] lg:shrink-0">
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
      <Entry label="Start from">{startWords(run)}</Entry>
      {startPage ? (
        startPage.ok ? (
          <>
            <Entry label="Page to start from">
              <span className="block font-semibold">{startPage.value.name}</span>
              <span className="text-soft">{pageTypeWords(startPage.value.type)}</span>
            </Entry>
            <Entry label="Short pieces link to">
              {startPage.value.name}, at the address the crawl of your site found for it. The link is added to each piece when it is
              scheduled.
            </Entry>
          </>
        ) : (
          <ErrorNote message={startPage.error} />
        )
      ) : null}
      {run.sourceType === "text" ? (
        <Entry label="The text">
          {run.sourceTitle ? <span className="block font-semibold">{run.sourceTitle}</span> : null}
          <span className="line-clamp-6 whitespace-pre-wrap text-soft">{run.sourceText ?? ""}</span>
        </Entry>
      ) : null}
      {run.sourceType === "video" ? <Entry label="The video">{run.sourceTitle ?? "Untitled"}</Entry> : null}
      {run.ragAngle ? <Entry label="Angle you gave this run">{run.ragAngle}</Entry> : null}
      {run.sourceType === "rag_project" && project?.ok ? <ProjectResearch view={project.value} /> : null}
      {run.sourceType === "text" ? (
        <Entry label="Research this run quotes">The text alone: every quote and figure in the pieces comes from it.</Entry>
      ) : null}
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

export function BriefColumn({ screen }: { screen: RunScreen }) {
  const { run, project } = screen;
  if (run.sourceType !== "rag_project" || project === null) {
    return (
      <Column title="Brief" className="lg:w-[420px] lg:shrink-0">
        <Notice tone="info">
          A run from {run.sourceType === "video" ? "a video" : "text"} has no Content Creator brief. It writes its own from the{" "}
          {run.sourceType === "video" ? "video" : "text"}, shown under Pieces as the run&apos;s brief.
        </Notice>
      </Column>
    );
  }
  if (!project.ok) {
    return (
      <Column title="Brief" className="lg:w-[420px] lg:shrink-0">
        <ReadFailed what="The project's brief" error={project.error} />
      </Column>
    );
  }
  const view = project.value;
  return (
    <Column title="Brief" className="lg:w-[420px] lg:shrink-0" actions={<EditBriefLink projectId={view.id} />}>
      {view.readable && view.refusal ? (
        <Notice tone="warn">{view.refusal} A new run from this project is refused until it is.</Notice>
      ) : null}
      <BriefFields view={view} />
    </Column>
  );
}

type RowKey = "brief" | PieceKey;
type RowState = PieceState | "unreadable";

interface Row {
  key: RowKey;
  name: string;
  place: string | null;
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

/** Each row of the Pieces column: the run's own brief first, then each piece the run makes, with its state. */
export function rowsOf(screen: RunScreen): Row[] {
  const { run, outputs, article } = screen;
  const { editorial, video } = outputs;
  const row = (key: RowKey, name: string, place: string | null, read: Read<unknown>, written: boolean): Row =>
    read.ok ? { key, name, place, state: pieceState(run.status, written), error: null } : { key, name, place, state: "unreadable", error: read.error };
  const written: Record<PieceKey, [Read<unknown>, boolean]> = {
    article: [article, article.ok && article.value !== null],
    post: [editorial, editorial.ok && !!editorial.value?.post],
    carousel: [editorial, editorial.ok && !!editorial.value?.carousel],
    script: [video, video.ok && !!video.value?.script],
    shorts: [video, video.ok && !!video.value?.shorts],
  };

  return [
    row("brief", "The run's brief", null, outputs.brief, outputs.brief.ok && outputs.brief.value !== null),
    ...(piecesFor(run.sourceType, startsFromPage(run)) ?? []).map((piece) => row(piece.key, piece.name, piece.place, ...written[piece.key])),
  ];
}

/** The row shown open: the one picked, or else the first piece written, or else the run's brief once written. */
export function openRow(rows: Row[], picked: string | null): Row | null {
  const chosen = rows.find((row) => row.key === picked);
  if (chosen) return chosen;
  return rows.find((row) => row.key !== "brief" && row.state === "written") ?? rows.find((row) => row.state === "written") ?? null;
}

function PieceBody({ screen, row }: { screen: RunScreen; row: Row }) {
  const { outputs, article, run } = screen;
  if (row.state === "unreadable") return <ErrorNote message={row.error ?? `${row.name} could not be read.`} />;
  if (row.state !== "written") {
    return <p className="text-sm text-soft">{PIECE_STATE_WORDS[row.state]}. It shows here once the run has written it.</p>;
  }
  switch (row.key) {
    case "brief":
      return outputs.brief.ok && outputs.brief.value ? <RunBriefBody brief={outputs.brief.value} /> : null;
    case "article":
      return article.ok && article.value ? <ArticleBody view={article.value} /> : null;
    case "post":
      return outputs.editorial.ok && outputs.editorial.value?.post ? <PostBody post={outputs.editorial.value.post} /> : null;
    case "carousel":
      return outputs.editorial.ok && outputs.editorial.value?.carousel ? <CarouselBody carousel={outputs.editorial.value.carousel} /> : null;
    case "script":
      return outputs.video.ok && outputs.video.value?.script ? <ScriptBody script={outputs.video.value.script} /> : null;
    case "shorts": {
      if (!outputs.video.ok || !outputs.video.value?.shorts) return null;
      const shorts = outputs.video.value.shorts;
      const segments = outputs.brief.ok ? (outputs.brief.value?.transcript?.segments ?? null) : null;
      return <ShortsBody shorts={shorts} segments={segments} cut={run.derivedMediaIds.length === shorts.cuts.length} />;
    }
  }
}

export function PiecesColumn({ screen }: { screen: RunScreen }) {
  const { run, outputs, steps } = screen;
  const rows = rowsOf(screen);
  const open = openRow(rows, screen.picked);
  return (
    <Column title="Pieces" className="lg:min-w-0 lg:flex-1">
      <p className="text-sm text-soft">{makesSentence(run.sourceType, startsFromPage(run))}</p>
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
                href={`/runs/${encodeURIComponent(run.id)}?piece=${row.key}`}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={`flex items-center justify-between gap-3 border-l-[3px] px-3 py-2.5 text-sm ${on ? "border-orange bg-ground" : "border-transparent hover:bg-ground"}`}
              >
                <span>
                  <b className={on ? "text-orange" : "text-navy"}>{row.name}</b>
                  {row.place ? <span className="ml-1.5 text-xs text-soft">{row.place}</span> : null}
                </span>
                <Badge tone={STATE_TONE[row.state]}>{row.state === "unreadable" ? "Cannot be read" : PIECE_STATE_WORDS[row.state]}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>
      {open ? (
        <section aria-label={open.name}>
          <h3 className="mb-2 font-heading text-base font-bold text-navy">{open.name}</h3>
          <PieceBody screen={screen} row={open} />
        </section>
      ) : null}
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
        {steps.ok ? <Timeline runId={run.id} initial={steps.value} /> : <ReadFailed what="The run's log" error={steps.error} />}
      </section>
    </Column>
  );
}

function OutCard({ place, note, children }: { place: string; note?: string; children: React.ReactNode }) {
  return (
    <article className="border border-line bg-white">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-[13px]">
        <b>{place}</b>
        {note ? <span className="text-xs font-semibold text-status-good">{note}</span> : null}
      </header>
      <div className="px-3 py-2.5 text-sm">{children}</div>
    </article>
  );
}

const LINK_ADDED = "The link to the long-form piece is added when it is scheduled.";

export function OutColumn({ screen }: { screen: RunScreen }) {
  const { run, outputs, article } = screen;
  const editorial = outputs.editorial.ok ? outputs.editorial.value : null;
  const video = outputs.video.ok ? outputs.video.value : null;
  const articleView = article.ok ? article.value : null;
  const cards: React.ReactNode[] = [];

  if (articleView) {
    cards.push(
      <OutCard key="article" place="LinkedIn: article" note="Copied out">
        <p className="font-semibold">{articleView.title}</p>
        <p className="mt-1 text-xs text-soft">
          {articleView.words} words{articleView.cta ? `, closing on ${articleView.cta.label}` : ""}. Copied from the planner into
          LinkedIn: it has no API for writing an article.
        </p>
      </OutCard>,
    );
  }
  if (editorial?.post) {
    cards.push(
      <OutCard key="post" place="LinkedIn: post">
        <p className="line-clamp-6 whitespace-pre-wrap">{editorial.post.text}</p>
        <div className="mt-2">
          <Hashtags tags={editorial.post.hashtags} />
        </div>
        <p className="mt-2 text-xs text-soft">{LINK_ADDED}</p>
      </OutCard>,
    );
  }
  if (editorial?.carousel) {
    cards.push(
      <OutCard key="carousel" place="LinkedIn: carousel" note={`1 of ${editorial.carousel.slides.length}`}>
        <div className="grid min-h-40 place-items-center bg-navy px-4 py-6 text-center text-white">
          <div>
            <p className="font-heading text-xl font-extrabold">{editorial.carousel.title}</p>
            <p className="mt-2 text-xs">A PDF of {counted(editorial.carousel.slides.length, "slide")}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-soft">{LINK_ADDED}</p>
      </OutCard>,
    );
  }
  if (video?.script) {
    cards.push(
      <OutCard key="script" place="YouTube: video script" note="Copied out">
        <p className="font-semibold">{video.script.hook}</p>
        <p className="mt-1 text-xs text-soft">
          About {spokenSeconds(scriptSpoken(video.script))} s spoken. Copied from the planner to record.
        </p>
      </OutCard>,
    );
  }
  if (video?.shorts) {
    video.shorts.cuts.forEach((short, i) =>
      cards.push(
        <OutCard key={`short-${i}`} place={`YouTube: Short ${i + 1}`}>
          <p className="font-semibold">{short.title}</p>
          <p className="mt-1">{short.caption}</p>
        </OutCard>,
      ),
    );
  }

  return (
    <Column title="What goes out" className="lg:w-[360px] lg:shrink-0">
      {cards.length === 0 ? (
        <div className="py-8 text-center">
          <h3 className="font-heading text-lg font-extrabold text-navy">Nothing written yet</h3>
          <p className="mt-2 text-sm text-soft">Each piece appears here as it will go out, once the run has written it.</p>
        </div>
      ) : (
        cards
      )}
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
