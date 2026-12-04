/**
 * Content Creator, where a project's brief is written and edited. This app shows the brief and never edits it, so each place that
 * shows it links here. The address is Content Creator's production one, as its README names it ("Production UI"); a project opens on
 * the section its address names, and `section=brief` is the brief's.
 */
export const CONTENT_CREATOR_ORIGIN = "https://content-creator-v2-phi.vercel.app";

/** Where the project's brief is edited in Content Creator. */
export function briefAddress(projectId: string): string {
  return `${CONTENT_CREATOR_ORIGIN}/app/projects/${encodeURIComponent(projectId)}?section=brief`;
}
