"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { startRun } from "@/app/(app)/runs/new/actions";
import { BriefFields, EditBriefLink, ProjectResearch } from "@/components/run/ProjectBrief";
import { Column, ErrorNote, Notice, ReadFailed, Workspace, buttonClass, fieldClass, labelClass } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import { bytesWords } from "@/lib/bytes";
import { briefAddress } from "@/lib/content-creator";
import type { MediaView, ProjectBriefView, RagPage, RagProject } from "@/lib/geekapi/runs/types";
import { readiness, SOURCE, START_HELP, START_WORDS, type Start } from "@/lib/new-run";
import { makesSentence } from "@/lib/run-pieces";
import { pageTypeWords } from "@/lib/words";

/**
 * The new run's form, in the run screen's frame: what the run starts from and its project, the project's Content Creator brief
 * read-only, and what the run will write. Picking a project reads its brief and pages on the server. Starting from the brief or a page
 * is offered only to the workspace that may use the RAG library.
 */
export function NewRunForm({
  ragAccess,
  projects,
  projectId,
  brief,
  pages,
  media,
}: {
  ragAccess: boolean;
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  brief: Outcome<ProjectBriefView> | null;
  pages: Outcome<RagPage[]> | null;
  media: Outcome<MediaView>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [start, setStart] = useState<Start>(ragAccess ? "brief" : "text");
  const [result, submit, pending] = useActionState(startRun, null);

  const chooseProject = (id: string) => router.replace(id ? `${pathname}?project=${encodeURIComponent(id)}` : pathname, { scroll: false });
  const starts: Start[] = ragAccess ? ["brief", "page", "text", "video"] : ["text", "video"];
  const fromProject = start === "brief" || start === "page";
  // A run is started from a person's video: staging also holds images, PDFs and the Shorts cut from videos.
  const videos = media.ok ? media.value.media.filter((item) => item.kind === "source" && item.contentType.startsWith("video/")) : null;
  const notReady = readiness(start, { projectId, brief, pages }, videos ? videos.length : null);
  const [sourceType, startsFromPage] = SOURCE[start];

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
          <Column title="Project" className="lg:w-[300px] lg:shrink-0">
            <fieldset>
              <legend className={`${labelClass} mb-1.5`}>Start from</legend>
              <div className="grid grid-flow-col border border-navy text-sm" role="group">
                {starts.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={start === choice}
                    onClick={() => setStart(choice)}
                    className={`border-l border-navy px-2 py-1.5 font-semibold first:border-l-0 ${start === choice ? "bg-navy text-white" : "bg-white text-navy hover:bg-ground"}`}
                  >
                    {START_WORDS[choice]}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm text-soft">{START_HELP[start]}</p>
            </fieldset>

            {fromProject ? (
              <ProjectFields projects={projects} projectId={projectId} pages={pages} brief={brief} start={start} onProject={chooseProject} />
            ) : start === "video" ? (
              <VideoFields media={media} />
            ) : (
              <TextFields />
            )}
          </Column>

          <Column
            title="Brief"
            className="lg:w-[420px] lg:shrink-0"
            actions={fromProject && projectId ? <EditBriefLink projectId={projectId} /> : undefined}
          >
            {fromProject ? (
              <BriefPane projectId={projectId} brief={brief} />
            ) : (
              <Notice tone="info">
                A run from {start === "video" ? "a video" : "text"} has no Content Creator brief. It writes its own from the{" "}
                {start === "video" ? "video" : "text"}.
              </Notice>
            )}
          </Column>

          <Column title="Pieces" className="lg:min-w-0 lg:flex-1">
            <div className="mx-auto max-w-md py-10 text-center">
              <h2 className="font-heading text-lg font-extrabold text-navy">Nothing written yet</h2>
              <p className="mt-2 text-sm text-soft">{makesSentence(sourceType, startsFromPage)}</p>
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

function ProjectFields({
  projects,
  projectId,
  pages,
  brief,
  start,
  onProject,
}: {
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  pages: Outcome<RagPage[]> | null;
  brief: Outcome<ProjectBriefView> | null;
  start: Start;
  onProject: (id: string) => void;
}) {
  if (!projects) return null;
  if (!projects.ok) return <ErrorNote message={`Your Content Creator projects could not be read: ${projects.error.message}`} />;
  if (projects.value.length === 0) {
    return <Notice tone="info">You have no Content Creator projects yet. A project&apos;s brief and research are what this run writes from.</Notice>;
  }

  return (
    <>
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
      {/* Keyed by project, so a page chosen for one project is never sent with another. */}
      {start === "page" && projectId ? <PageChoice key={projectId} pages={pages} /> : null}
      <div className="space-y-1">
        <label htmlFor="ragAngle" className={labelClass}>
          Angle for this run <span className="font-normal text-soft">(optional)</span>
        </label>
        <input id="ragAngle" name="ragAngle" maxLength={500} className={fieldClass} placeholder="What the pieces should argue, and for whom" />
        <p className="text-xs text-soft">Left empty, the run works from the brief alone.</p>
      </div>
      {brief?.ok ? <ProjectResearch view={brief.value} /> : null}
    </>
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
