import Link from "next/link";
import { ErrorNote, Notice, Panel, counted } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import {
  briefSchema,
  editorialSchema,
  qaReportSchema,
  readStored,
  videoSchema,
  type Read,
  type StoredBrief,
  type StoredEditorial,
  type StoredQaReport,
  type StoredVideo,
  type Violation,
} from "@/lib/repurposing/outputs";
import type { ArticleView, Workflow } from "@/lib/repurposing/types";
import { clockWords } from "@/lib/clock";
import { agentWords } from "@/lib/words";

/** A script's spoken length at 2.5 words a second, the rate the judge holds it to. */
function spokenSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round(words / 2.5);
}

/**
 * What the run has produced so far, each piece as its agent wrote it and the judge passed it. A stored piece that cannot be
 * read is said, never left out. The article is GeekAPI's own rendering (SectionHtmlRenderer), shown as it is: this app
 * makes no markup of its own from it.
 */
export function RunOutputs({ workflow, article }: { workflow: Workflow; article: Outcome<ArticleView> | null }) {
  const brief = readStored(briefSchema, workflow.contentBrief, "The brief");
  const editorial = readStored(editorialSchema, workflow.editorialOutputs, "The written pieces");
  const video = readStored(videoSchema, workflow.videoOutputs, "The video pieces");
  const qa = readStored(qaReportSchema, workflow.qaReport, "The QA report");

  return (
    <>
      <BriefPanel read={brief} />
      <ArticlePanel workflow={workflow} article={article} />
      <PiecesPanel editorial={editorial} />
      <ScriptPanel video={video} />
      <ShortsPanel video={video} brief={brief} clips={workflow.derivedMediaIds} />
      <QaPanel read={qa} />
      {workflow.status === "completed" ? (
        <Notice tone="good">
          The drafts are in your <Link href="/planner" className="font-semibold underline">planner</Link>.
        </Notice>
      ) : null}
    </>
  );
}

function BriefPanel({ read }: { read: Read<StoredBrief | null> }) {
  if (!read.ok) return <ErrorNote message={read.error} />;
  if (!read.value) return null;
  const { brief, page } = read.value;
  return (
    <Panel title="Brief">
      <dl className="space-y-3 text-sm">
        {page ? (
          <div>
            <dt className="font-semibold">Long-form piece</dt>
            <dd>{page.title} (the published page this run started from)</dd>
          </div>
        ) : null}
        <div>
          <dt className="font-semibold">Angle</dt>
          <dd>{brief.angle}</dd>
        </div>
        <div>
          <dt className="font-semibold">Audience</dt>
          <dd>{brief.audience}</dd>
        </div>
        <div>
          <dt className="font-semibold">Key points</dt>
          <dd>
            <ul className="list-disc space-y-1 pl-5">
              {brief.keyPoints.map((point, i) => (
                <li key={i}>{point}</li>
              ))}
            </ul>
          </dd>
        </div>
        {brief.citations.length > 0 ? (
          <div>
            <dt className="font-semibold">Citations, each confirmed on its page by the RAG library</dt>
            <dd>
              <ul className="space-y-2">
                {brief.citations.map((citation) => (
                  <li key={citation.id} className="rounded-md bg-muted px-3 py-2">
                    <q>{citation.quote}</q>
                    <a href={citation.url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-xs text-brand-ocean-blue underline">
                      {citation.url}
                    </a>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
        {brief.quotableMoments.length > 0 ? (
          <div>
            <dt className="font-semibold">Quotable moments</dt>
            <dd>
              <ul className="list-disc space-y-1 pl-5">
                {brief.quotableMoments.map((moment, i) => (
                  <li key={i}>
                    <q>{moment.quote}</q>
                    {moment.startMs != null && moment.endMs != null ? (
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {clockWords(moment.startMs)} to {clockWords(moment.endMs)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
    </Panel>
  );
}

function ArticlePanel({ workflow, article }: { workflow: Workflow; article: Outcome<ArticleView> | null }) {
  if (workflow.ragPageId) return null;
  if (!article) return null;
  if (!article.ok) {
    // Not written yet is the one refusal that is not a failure.
    if (article.error.status === 404) return null;
    return <ErrorNote message={`The article could not be read: ${article.error.message}`} />;
  }
  const view = article.value;
  return (
    <Panel title="Article">
      <p className="mb-4 text-xs text-muted-foreground">
        <span className="font-mono">{view.words}</span> words
        {view.cta ? (
          <>
            {" "}
            · closes on <span className="font-semibold">{view.cta.label}</span>
          </>
        ) : (
          " · its CTA is attached once the run passes QA"
        )}
      </p>
      <h3 className="text-xl font-bold text-brand-maastricht-blue">{view.title}</h3>
      <div
        className="mt-3 text-sm leading-relaxed [&_a]:font-semibold [&_a]:text-brand-ocean-blue [&_a]:underline [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:mt-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-6"
        // The one place this app shows HTML it did not build: SectionHtmlRenderer's fragment, encoded and balanced by
        // construction in GeekAPI, with every link set by code (source-rules.test.ts allows this file alone).
        dangerouslySetInnerHTML={{ __html: view.html }}
      />
    </Panel>
  );
}

function PiecesPanel({ editorial }: { editorial: Read<StoredEditorial | null> }) {
  if (!editorial.ok) return <ErrorNote message={editorial.error} />;
  const value = editorial.value;
  if (!value || (!value.post && !value.carousel)) return null;
  return (
    <Panel title="LinkedIn">
      <div className="grid gap-6 lg:grid-cols-2">
        {value.post ? (
          <div>
            <h3 className="text-sm font-semibold">Post</h3>
            <p className="mt-2 whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{value.post.text}</p>
            <p className="mt-2 flex flex-wrap gap-2 text-xs">
              {value.post.hashtags.map((tag) => (
                <span key={tag} className="rounded-full bg-brand-frost-aqua px-2 py-0.5 text-brand-maastricht-blue">
                  #{tag}
                </span>
              ))}
            </p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{value.post.text.length} characters</p>
          </div>
        ) : null}
        {value.carousel ? (
          <div>
            <h3 className="text-sm font-semibold">
              Carousel: {value.carousel.title} ({counted(value.carousel.slides.length, "slide")})
            </h3>
            <ol className="mt-2 space-y-2">
              {value.carousel.slides.map((slide, i) => (
                <li key={i} className="rounded-md border border-border px-3 py-2 text-sm">
                  <p className="font-semibold">
                    <span className="font-mono text-xs text-muted-foreground">{i + 1}.</span> {slide.heading}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{slide.body}</p>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

function ScriptPanel({ video }: { video: Read<StoredVideo | null> }) {
  if (!video.ok) return <ErrorNote message={video.error} />;
  const script = video.value?.script;
  if (!script) return null;
  const spoken = [script.hook, ...script.beats.map((beat) => beat.spoken), script.close].join(" ");
  return (
    <Panel title="Video script">
      <p className="mb-3 font-mono text-xs text-muted-foreground">About {spokenSeconds(spoken)} s spoken</p>
      <div className="space-y-3 text-sm">
        <p>
          <span className="font-semibold">Hook: </span>
          {script.hook}
        </p>
        <ol className="space-y-2">
          {script.beats.map((beat, i) => (
            <li key={i} className="rounded-md bg-muted px-3 py-2">
              <p>{beat.spoken}</p>
              <p className="mt-1 text-xs text-muted-foreground">B-roll: {beat.bRoll}</p>
            </li>
          ))}
        </ol>
        <p>
          <span className="font-semibold">Close: </span>
          {script.close}
        </p>
      </div>
    </Panel>
  );
}

/**
 * A video run's Shorts: each one's title and caption, and where in the video it runs, read off the transcript the run kept
 * with its brief. Once the media server has cut them, each has its clip; until then the Shorts are only chosen.
 */
function ShortsPanel({ video, brief, clips }: { video: Read<StoredVideo | null>; brief: Read<StoredBrief | null>; clips: string[] }) {
  if (!video.ok) return null;
  const shorts = video.value?.shorts;
  if (!shorts) return null;
  const segments = brief.ok ? (brief.value?.transcript?.segments ?? null) : null;
  const cut = clips.length === shorts.cuts.length;
  return (
    <Panel title={counted(shorts.cuts.length, "Short")}>
      <p className="mb-3 text-xs text-muted-foreground">
        {cut ? "Cut from the video, one clip each." : "Chosen from the transcript; the media server cuts them next."}
      </p>
      <ol className="space-y-3 text-sm">
        {shorts.cuts.map((short, i) => {
          const first = segments?.[short.firstSegment];
          const last = segments?.[short.lastSegment];
          return (
            <li key={i} className="rounded-md bg-muted px-3 py-2">
              <p className="font-semibold">{short.title}</p>
              <p className="mt-1">{short.caption}</p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">
                {first && last
                  ? `${clockWords(first.startMs)} to ${clockWords(last.endMs)}, ${Math.round((last.endMs - first.startMs) / 1000)} s`
                  : `Segments ${short.firstSegment} to ${short.lastSegment}, which the transcript does not have`}
              </p>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function QaPanel({ read }: { read: Read<StoredQaReport | null> }) {
  if (!read.ok) return <ErrorNote message={read.error} />;
  if (!read.value) return null;
  const report = read.value;
  return (
    <Panel title="QA">
      {report.first.length === 0 ? (
        <p className="text-sm font-semibold text-green-800">Every piece passed the judge on its first reading.</p>
      ) : (
        <div className="space-y-4 text-sm">
          <Violations title="The judge's first reading" violations={report.first} />
          {report.revisions.length > 0 ? (
            <div>
              <h3 className="font-semibold">What each writer was asked to change</h3>
              <ul className="mt-1 space-y-2">
                {report.revisions.map((revision, i) => (
                  <li key={i} className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                    <span className="font-semibold">{agentWords(revision.agent)}: </span>
                    <span className="whitespace-pre-wrap">{revision.instructions}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {report.final.length === 0 ? (
            <p className="font-semibold text-green-800">After the revisions, every piece passed.</p>
          ) : (
            <Violations title="The judge's final reading" violations={report.final} />
          )}
        </div>
      )}
    </Panel>
  );
}

function Violations({ title, violations }: { title: string; violations: Violation[] }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {violations.map((violation, i) => (
          <li key={i}>
            <span className="font-semibold">{agentWords(violation.agent)}</span>: {violation.detail}
            {violation.text ? <q className="ml-1 text-muted-foreground">{violation.text}</q> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
