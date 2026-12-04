import type { Outcome } from "@/lib/api-error";
import type { ProjectBriefView, RagPage } from "@/lib/geekapi/runs/types";

/** What a new run starts from: a project's brief, one of its published pages, pasted text, or a video on the media server. */
export type Start = "brief" | "page" | "text" | "video";

export const START_WORDS: Record<Start, string> = { brief: "The brief", page: "A page", text: "Text", video: "A video" };

export const START_HELP: Record<Start, string> = {
  brief: "Written from the project's brief and its research alone. No existing page is needed.",
  page: "Written from one of the project's published long-form pages. The page is the long-form piece, and the short pieces link to it.",
  text: "Written from the text you paste. Every quote and figure in the pieces must come from it.",
  video: "Written from what is said in the video, which is transcribed first. Its Shorts are cut from it.",
};

/** The source type GeekAPI is asked for, and whether the run starts from a page, for each choice. */
export const SOURCE: Record<Start, [string, boolean]> = {
  brief: ["rag_project", false],
  page: ["rag_project", true],
  text: ["text", false],
  video: ["video", false],
};

/**
 * Whether the form may be sent, and if not, what is missing, said where Run would be. A project's brief that is not finished is said
 * here before the form is filled; GeekAPI refuses the run all the same.
 */
export function readiness(
  start: Start,
  project: { projectId: string | null; brief: Outcome<ProjectBriefView> | null; pages: Outcome<RagPage[]> | null },
  videos: number | null,
): string | null {
  if (start === "brief" || start === "page") {
    if (!project.projectId) return "Choose a project to run.";
    if (!project.brief) return "The project's brief has not been read.";
    if (!project.brief.ok) return "The project's brief could not be read, so the run cannot start.";
    if (project.brief.value.refusal) return project.brief.value.refusal;
    if (start === "page") {
      if (!project.pages || !project.pages.ok) return "The project's pages could not be read, so a run cannot start from one.";
      if (project.pages.value.length === 0) return "This project has no published long-form page yet. Start from the brief instead.";
    }
    return null;
  }
  if (start === "video" && !videos) return "There is no video on the media server to start from.";
  return null;
}

