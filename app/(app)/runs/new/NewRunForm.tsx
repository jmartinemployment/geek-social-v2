"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { startRun } from "@/app/(app)/runs/new/actions";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import { bytesWords } from "@/lib/bytes";
import type { MediaView, RagPage, RagProject } from "@/lib/geekapi/runs/types";
import { pageTypeWords } from "@/lib/words";

type Source = "rag_project" | "text" | "video";

/**
 * The new run's form. An indexed project (offered only to the workspace that may use the RAG library) writes from the
 * project's crawled site, its partners and its competitors, either from one of its published long-form pages or as a new
 * article. Text writes from what is pasted. A video writes from its transcript and cuts Shorts from it. Changing the
 * project reads its pages on the server.
 */
export function NewRunForm({
  ragAccess,
  projects,
  projectId,
  pages,
  media,
}: {
  ragAccess: boolean;
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  pages: Outcome<RagPage[]> | null;
  media: Outcome<MediaView>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [source, setSource] = useState<Source>(ragAccess ? "rag_project" : "text");
  const [result, submit, pending] = useActionState(startRun, null);

  const chooseProject = (id: string) => router.replace(id ? `${pathname}?project=${encodeURIComponent(id)}` : pathname, { scroll: false });

  return (
    <form action={submit} className="space-y-6">
      <fieldset className="space-y-2">
        <legend className={labelClass}>Start from</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {ragAccess ? (
            <label className="flex items-center gap-2">
              <input type="radio" name="source" value="rag_project" checked={source === "rag_project"} onChange={() => setSource("rag_project")} />
              An indexed project
            </label>
          ) : null}
          <label className="flex items-center gap-2">
            <input type="radio" name="source" value="text" checked={source === "text"} onChange={() => setSource("text")} />
            Text
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="source" value="video" checked={source === "video"} onChange={() => setSource("video")} />
            A video
          </label>
        </div>
      </fieldset>

      {source === "rag_project" ? (
        <ProjectFields projects={projects} projectId={projectId} pages={pages} onProject={chooseProject} />
      ) : source === "video" ? (
        <VideoFields media={media} />
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="sourceTitle" className={labelClass}>
              Title <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <input id="sourceTitle" name="sourceTitle" maxLength={300} className={fieldClass} />
          </div>
          <div className="space-y-1">
            <label htmlFor="sourceText" className={labelClass}>
              Text
            </label>
            <textarea id="sourceText" name="sourceText" required rows={14} className={fieldClass} />
            <p className="text-xs text-muted-foreground">Every quote and figure in the pieces must come from this text.</p>
          </div>
        </div>
      )}

      {result && !result.ok ? <ErrorNote message={result.error} /> : null}
      <button type="submit" disabled={pending} className={buttonClass.primary}>
        {pending ? "Starting…" : "Start the run"}
      </button>
    </form>
  );
}

function VideoFields({ media }: { media: Outcome<MediaView> }) {
  if (!media.ok) {
    if (media.error.code === "not_configured") {
      return <Notice tone="info">The media server is not set up yet. Video runs open once it is.</Notice>;
    }
    return <ErrorNote message={`Your uploads could not be read: ${media.error.message}`} />;
  }
  // A run is started from a person's video: staging also holds images, PDFs and the Shorts cut from videos.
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
    <div className="space-y-4">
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
        <p className="text-xs text-muted-foreground">
          The video is transcribed first; every quote and figure in the pieces must come from what is said in it, and its Shorts are cut
          from it.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="videoTitle" className={labelClass}>
          Title <span className="font-normal text-muted-foreground">(optional; the file&apos;s name when left empty)</span>
        </label>
        <input id="videoTitle" name="videoTitle" maxLength={255} className={fieldClass} />
      </div>
    </div>
  );
}

function ProjectFields({
  projects,
  projectId,
  pages,
  onProject,
}: {
  projects: Outcome<RagProject[]> | null;
  projectId: string | null;
  pages: Outcome<RagPage[]> | null;
  onProject: (id: string) => void;
}) {
  if (!projects) return null;
  if (!projects.ok) return <ErrorNote message={`Your indexed projects could not be read: ${projects.error.message}`} />;
  if (projects.value.length === 0) {
    return <Notice tone="info">You have no Content Creator projects yet. A project&apos;s crawled site is what an indexed run writes from.</Notice>;
  }

  return (
    <div className="space-y-4">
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
      <div className="space-y-1">
        <label htmlFor="ragAngle" className={labelClass}>
          Angle
        </label>
        <input id="ragAngle" name="ragAngle" required maxLength={500} className={fieldClass} placeholder="What the pieces should argue, and for whom" />
      </div>
      {/* Keyed by project, so a page chosen for one project is never sent with another. */}
      {projectId ? <PageChoice key={projectId} pages={pages} /> : null}
    </div>
  );
}

function PageChoice({ pages }: { pages: Outcome<RagPage[]> | null }) {
  if (!pages) return null;
  if (!pages.ok) return <ErrorNote message={`The project's pages could not be read: ${pages.error.message}`} />;
  return (
    <div className="space-y-1">
      <label htmlFor="startFrom" className={labelClass}>
        The long-form piece
      </label>
      <select id="startFrom" name="startFrom" defaultValue="new" className={fieldClass}>
        <option value="new">Write a new article</option>
        {pages.value.map((page) => (
          <option key={page.id} value={page.id}>
            {page.name} ({pageTypeWords(page.type)})
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">
        From a published page, the page is the long-form piece and the short pieces link to its address. A new article is written
        when none is chosen.
      </p>
    </div>
  );
}
