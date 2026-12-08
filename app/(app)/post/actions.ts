"use server";

import { redirect } from "next/navigation";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { PiecesRequest, StartRequest } from "@/lib/geekapi/runs/types";
import { NO_LINK } from "@/lib/new-run";
import { kindWords } from "@/lib/words";

/**
 * What the run makes and where it goes, read from the form: each ticked kind with its count, the ticked places, the page the short
 * pieces link to (a run from the brief) and the CTA for the ads. Only the shape is checked here (a count is a whole number); GeekAPI
 * checks every rule of what may be made and where, and its refusal is shown.
 */
function piecesOf(form: FormData, start: string): PiecesRequest | string {
  const counts: Record<string, number> = {};
  for (const kind of form.getAll("kinds").map(String)) {
    const typed = String(form.get(`count-${kind}`) ?? "").trim();
    if (!/^\d{1,3}$/.test(typed)) return `Say how many to make of ${kindWords(kind)}, as a whole number.`;
    counts[kind] = Number(typed);
  }
  const linkPage = start === "brief" ? String(form.get("linkPageId") ?? "").trim() : "";
  const ctaId = String(form.get("ctaId") ?? "").trim();
  return {
    counts,
    places: form.getAll("places").map(String),
    linkPageId: linkPage && linkPage !== NO_LINK ? linkPage : null,
    ctaId: ctaId || null,
  };
}

/**
 * Starts a run from the form and opens it. Only the shape is checked here; GeekAPI checks everything else (the project is the
 * person's and its brief is finished, the page is one of its long-form pages, the workspace may use the RAG library, the video is one
 * of the workspace's uploads, and what the run makes and where it goes) and its refusal is shown. The angle is optional: left empty,
 * the run works from the brief alone.
 */
export async function startRun(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const start = String(form.get("start") ?? "");
  const pieces = piecesOf(form, start);
  if (typeof pieces === "string") return { ok: false, error: pieces };

  let request: StartRequest;
  if (start === "site") {
    const ragProjectId = String(form.get("ragProjectId") ?? "").trim();
    const ragAngle = String(form.get("ragAngle") ?? "").trim();
    const siteRunId = String(form.get("siteRunId") ?? "").trim();
    const sitePageId = String(form.get("sitePageId") ?? "").trim();
    if (!ragProjectId) return { ok: false, error: "Choose a project." };
    if (!siteRunId || !sitePageId) return { ok: false, error: "Choose the page of your site the run starts from." };
    request = { sourceType: "rag_project", ragProjectId, ragAngle: ragAngle || null, ragPageId: null, siteRunId, sitePageId, ...pieces };
  } else if (start === "brief" || start === "page") {
    const ragProjectId = String(form.get("ragProjectId") ?? "").trim();
    const ragAngle = String(form.get("ragAngle") ?? "").trim();
    if (!ragProjectId) return { ok: false, error: "Choose a project." };
    let ragPageId: string | null = null;
    if (start === "page") {
      ragPageId = String(form.get("ragPageId") ?? "").trim();
      if (!ragPageId) return { ok: false, error: "Choose the page the run starts from." };
    }
    request = { sourceType: "rag_project", ragProjectId, ragAngle: ragAngle || null, ragPageId, ...pieces };
  } else if (start === "video") {
    const sourceMediaId = String(form.get("sourceMediaId") ?? "").trim();
    const sourceTitle = String(form.get("videoTitle") ?? "").trim();
    if (!sourceMediaId) return { ok: false, error: "Choose a video." };
    request = { sourceType: "video", sourceMediaId, sourceTitle: sourceTitle || null, ...pieces };
  } else if (start === "text") {
    const sourceText = String(form.get("sourceText") ?? "").trim();
    const sourceTitle = String(form.get("sourceTitle") ?? "").trim();
    if (!sourceText) return { ok: false, error: "Paste the text the pieces are written from." };
    request = { sourceType: "text", sourceTitle: sourceTitle || null, sourceText, ...pieces };
  } else {
    return { ok: false, error: "Choose what the run starts from." };
  }

  let runId = "";
  const result = await act(async () => {
    runId = (await actionApi.startRun(request)).id;
  });
  if (!result.ok) return result;
  redirect(`/post/${encodeURIComponent(runId)}`);
}
