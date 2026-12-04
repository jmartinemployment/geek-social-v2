import { counted } from "@/components/ui";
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
} from "@/lib/geekapi/runs/outputs";
import type { AgentRun, ArticleView } from "@/lib/geekapi/runs/types";
import { clockWords } from "@/lib/clock";
import { agentWords } from "@/lib/words";

/**
 * What a run has produced, read from what it stored, and each piece's body as the run screen shows it. A stored output that cannot
 * be read is said, never left out. The article is GeekAPI's own rendering (SectionHtmlRenderer), shown as it is: this app makes no
 * markup of its own from it.
 */

export interface RunOutputs {
  brief: Read<StoredBrief | null>;
  editorial: Read<StoredEditorial | null>;
  video: Read<StoredVideo | null>;
  qa: Read<StoredQaReport | null>;
}

export function readRunOutputs(run: AgentRun): RunOutputs {
  return {
    brief: readStored(briefSchema, run.contentBrief, "The run's brief"),
    editorial: readStored(editorialSchema, run.editorialOutputs, "The written pieces"),
    video: readStored(videoSchema, run.videoOutputs, "The video pieces"),
    qa: readStored(qaReportSchema, run.qaReport, "The QA report"),
  };
}

/**
 * The article, when one is written: its view, null while it is not written yet (GeekAPI's 404, the one refusal that is not a
 * failure), or the failure to read it.
 */
export function articleOf(article: Outcome<ArticleView> | null): Read<ArticleView | null> {
  if (!article) return { ok: true, value: null };
  if (article.ok) return { ok: true, value: article.value };
  if (article.error.status === 404) return { ok: true, value: null };
  return { ok: false, error: `The article could not be read: ${article.error.message}` };
}

/** A script's spoken length at 2.5 words a second, the rate the judge holds it to. */
export function spokenSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.round(words / 2.5);
}

const sub = "text-xs font-semibold tracking-[.02em] text-soft";
const box = "rounded-[3px] border border-line bg-white px-3 py-2";

/** The brief the run wrote for itself: its angle, its reader, its points, and the quotes the RAG library confirmed. */
export function RunBriefBody({ brief }: { brief: StoredBrief }) {
  const { brief: written, page } = brief;
  return (
    <dl className="space-y-3 text-sm">
      {page ? (
        <div>
          <dt className={sub}>Long-form piece</dt>
          <dd>{page.title}, the published page this run started from</dd>
        </div>
      ) : null}
      <div>
        <dt className={sub}>Angle</dt>
        <dd>{written.angle}</dd>
      </div>
      <div>
        <dt className={sub}>Reader</dt>
        <dd>{written.audience}</dd>
      </div>
      <div>
        <dt className={sub}>Key points</dt>
        <dd>
          <ul className="list-disc space-y-1 pl-5">
            {written.keyPoints.map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
        </dd>
      </div>
      {written.citations.length > 0 ? (
        <div>
          <dt className={sub}>Quotes, each confirmed on its page by the RAG library</dt>
          <dd>
            <ul className="space-y-2">
              {written.citations.map((citation) => (
                <li key={citation.id} className={box}>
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
      {written.quotableMoments.length > 0 ? (
        <div>
          <dt className={sub}>Quotable moments</dt>
          <dd>
            <ul className="list-disc space-y-1 pl-5">
              {written.quotableMoments.map((moment, i) => (
                <li key={i}>
                  <q>{moment.quote}</q>
                  {moment.startMs != null && moment.endMs != null ? (
                    <span className="ml-2 font-mono text-xs text-soft">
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
  );
}

export function ArticleBody({ view }: { view: ArticleView }) {
  return (
    <div>
      <p className="text-xs text-soft">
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
      <h3 className="mt-2 font-heading text-xl font-extrabold text-navy">{view.title}</h3>
      <div
        className="mt-3 text-sm leading-relaxed [&_a]:font-semibold [&_a]:text-brand-ocean-blue [&_a]:underline [&_h2]:mt-6 [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-bold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:mt-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-6"
        // The one place this app shows HTML it did not build: SectionHtmlRenderer's fragment, encoded and balanced by
        // construction in GeekAPI, with every link set by code (source-rules.test.ts allows this file alone).
        dangerouslySetInnerHTML={{ __html: view.html }}
      />
    </div>
  );
}

type Post = NonNullable<StoredEditorial["post"]>;
type Carousel = NonNullable<StoredEditorial["carousel"]>;
type Script = NonNullable<StoredVideo["script"]>;
type Shorts = NonNullable<StoredVideo["shorts"]>;
type Segment = NonNullable<StoredBrief["transcript"]>["segments"][number];

export function Hashtags({ tags }: { tags: string[] }) {
  return (
    <p className="flex flex-wrap gap-1.5 text-xs">
      {tags.map((tag) => (
        <span key={tag} className="rounded-xl border border-field px-2.5 py-px text-navy">
          #{tag}
        </span>
      ))}
    </p>
  );
}

export function PostBody({ post }: { post: Post }) {
  return (
    <div className="space-y-2">
      <p className={`whitespace-pre-wrap text-sm ${box}`}>{post.text}</p>
      <Hashtags tags={post.hashtags} />
      <p className="font-mono text-xs text-soft">{post.text.length} characters</p>
    </div>
  );
}

export function CarouselBody({ carousel }: { carousel: Carousel }) {
  return (
    <div>
      <p className="text-sm font-semibold">
        {carousel.title} ({counted(carousel.slides.length, "slide")})
      </p>
      <ol className="mt-2 space-y-2">
        {carousel.slides.map((slide, i) => (
          <li key={i} className={`text-sm ${box}`}>
            <p className="font-semibold">
              <span className="font-mono text-xs text-soft">{i + 1}.</span> {slide.heading}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{slide.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function scriptSpoken(script: Script): string {
  return [script.hook, ...script.beats.map((beat) => beat.spoken), script.close].join(" ");
}

export function ScriptBody({ script }: { script: Script }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="font-mono text-xs text-soft">About {spokenSeconds(scriptSpoken(script))} s spoken</p>
      <p>
        <span className="font-semibold">Hook: </span>
        {script.hook}
      </p>
      <ol className="space-y-2">
        {script.beats.map((beat, i) => (
          <li key={i} className={box}>
            <p>{beat.spoken}</p>
            <p className="mt-1 text-xs text-soft">B-roll: {beat.bRoll}</p>
          </li>
        ))}
      </ol>
      <p>
        <span className="font-semibold">Close: </span>
        {script.close}
      </p>
    </div>
  );
}

/**
 * A video run's Shorts: each one's title and caption, and where in the video it runs, read off the transcript the run kept with its
 * brief. Once the media server has cut them, each has its clip; until then the Shorts are only chosen.
 */
export function ShortsBody({ shorts, segments, cut }: { shorts: Shorts; segments: Segment[] | null; cut: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-soft">{cut ? "Cut from the video, one clip each." : "Chosen from the transcript; the media server cuts them next."}</p>
      <ol className="space-y-2">
        {shorts.cuts.map((short, i) => {
          const first = segments?.[short.firstSegment];
          const last = segments?.[short.lastSegment];
          return (
            <li key={i} className={box}>
              <p className="font-semibold">{short.title}</p>
              <p className="mt-1">{short.caption}</p>
              <p className="mt-1 font-mono text-xs text-soft">
                {first && last
                  ? `${clockWords(first.startMs)} to ${clockWords(last.endMs)}, ${Math.round((last.endMs - first.startMs) / 1000)} s`
                  : `Segments ${short.firstSegment} to ${short.lastSegment}, which the transcript does not have`}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The judge's report: what it found first, what each writer was asked to change, and what it found after. */
export function QaBody({ report }: { report: StoredQaReport }) {
  if (report.first.length === 0) {
    return <p className="text-sm font-semibold text-status-good">Every piece passed the judge on its first reading.</p>;
  }
  return (
    <div className="space-y-4 text-sm">
      <Violations title="The judge's first reading" violations={report.first} />
      {report.revisions.length > 0 ? (
        <div>
          <h3 className="font-semibold">What each writer was asked to change</h3>
          <ul className="mt-1 space-y-2">
            {report.revisions.map((revision, i) => (
              <li key={i} className="rounded-[3px] bg-status-wait-bg px-3 py-2 text-[#6b4500]">
                <span className="font-semibold">{agentWords(revision.agent)}: </span>
                <span className="whitespace-pre-wrap">{revision.instructions}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {report.final.length === 0 ? (
        <p className="font-semibold text-status-good">After the revisions, every piece passed.</p>
      ) : (
        <Violations title="The judge's final reading" violations={report.final} />
      )}
    </div>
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
            {violation.text ? <q className="ml-1 text-soft">{violation.text}</q> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
